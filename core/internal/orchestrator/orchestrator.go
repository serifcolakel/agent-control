package orchestrator

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"github.com/serifcolakel/agent-control/core/internal/config"
	"github.com/serifcolakel/agent-control/core/internal/controlplane"
	"github.com/serifcolakel/agent-control/core/internal/hooks"
	"github.com/serifcolakel/agent-control/core/internal/memory"
	"github.com/serifcolakel/agent-control/core/internal/models"
	"github.com/serifcolakel/agent-control/core/internal/provider"
	"github.com/serifcolakel/agent-control/core/internal/strategies"
	"github.com/serifcolakel/agent-control/core/internal/tracker"
)

// Orchestrator coordinates the task lifecycle: fetch, process, finalize.
type Orchestrator struct {
	AgentID               string
	AgentConfig           map[string]any
	Tracker               tracker.TrackerAdapter
	Provider              provider.ProviderAdapter
	Memory                *memory.MemoryStore
	MaxTasksPerCycle      int
	CooldownMinutesOnFail int
	TargetRepoDir         string
	PromptManager         *strategies.PromptManager
	HookRunner            *hooks.HookRunner
	notificationFn        func(string) // sendTelegramMessage equivalent
}

// OrchestratorOption is a functional option for the orchestrator.
type OrchestratorOption func(*Orchestrator)

func WithHookRunner(hr *hooks.HookRunner) OrchestratorOption {
	return func(o *Orchestrator) {
		o.HookRunner = hr
	}
}

func WithNotificationFn(fn func(string)) OrchestratorOption {
	return func(o *Orchestrator) {
		o.notificationFn = fn
	}
}

func NewOrchestrator(
	agentID string,
	agentConfig map[string]any,
	trk tracker.TrackerAdapter,
	prov provider.ProviderAdapter,
	mem *memory.MemoryStore,
	maxTasks int,
	cooldownMinutes int,
	targetRepoDir string,
	opts ...OrchestratorOption,
) *Orchestrator {
	o := &Orchestrator{
		AgentID:               agentID,
		AgentConfig:           agentConfig,
		Tracker:               trk,
		Provider:              prov,
		Memory:                mem,
		MaxTasksPerCycle:      maxTasks,
		CooldownMinutesOnFail: cooldownMinutes,
		TargetRepoDir:         targetRepoDir,
		PromptManager:         strategies.GetStrategy(),
		notificationFn:        func(string) {},
	}
	for _, opt := range opts {
		opt(o)
	}
	return o
}

// CheckCycleGate runs pre-hooks as a cycle gate. Returns false if blocked.
func (o *Orchestrator) CheckCycleGate() bool {
	if o.HookRunner == nil {
		return true
	}
	ctx := map[string]any{
		"agent_id":        o.AgentID,
		"trigger":         "pre",
		"task_identifier": "CYCLE-GATE",
		"task_title":      "Cycle gate — before any task or pre-flight",
		"timestamp":       time.Now().UTC().Format(time.RFC3339),
	}
	preResult := o.HookRunner.RunPreHooks(ctx)
	if !preResult.Success {
		slog.Info("pre-hook blocked cycle start", "agent", o.AgentID)
		o.Memory.RecordEvent(o.AgentID, "cycle_aborted", "CYCLE-GATE", "Pre-hook blocked", nil)
		return false
	}
	return true
}

// RunCycle executes one full task cycle. Returns the number of tasks processed.
func (o *Orchestrator) RunCycle() int {
	o.Memory.RecordEvent(o.AgentID, "cycle_start", "", "", nil)

	candidates, err := o.Tracker.FetchReadyTasks(20)
	if err != nil || len(candidates) == 0 {
		slog.Info("no eligible tasks found", "agent", o.AgentID)
		if o.shouldRunWithoutTasks() {
			slog.Info("running prompt-only cycle", "agent", o.AgentID)
			syntheticTask := o.buildPromptOnlyTask()
			if o.processTask(syntheticTask) {
				o.gitCommitMetadata(syntheticTask)
				o.sendStartupMessageIfNeeded()
				return 1
			}
		}
		o.Memory.RecordEvent(o.AgentID, "idle", "", "", nil)
		o.sendStartupMessageIfNeeded()
		return 0
	}

	processed := 0
	for _, task := range candidates {
		if processed >= o.MaxTasksPerCycle {
			break
		}
		inCooldown, err := o.Memory.IsInCooldown(task.ID)
		if err == nil && inCooldown {
			slog.Info("skipping task (cooldown)", "agent", o.AgentID, "task", task.Identifier)
			continue
		}

		o.syncRepo(task)

		if o.processTask(task) {
			processed++
			o.gitCommitMetadata(task)
		}
	}

	o.sendStartupMessageIfNeeded()
	return processed
}

// RunDiscovery runs a single discovery cycle (codebase audit + backlog management).
func (o *Orchestrator) RunDiscovery() int {
	task := models.Task{
		ID: "discovery-agent", Identifier: "PO-AGENT",
		Title: "Discovery cycle",
		Description: func() string {
			if inst, ok := o.AgentConfig["instruction"].(string); ok {
				return inst
			}
			return "Run a discovery cycle based on current context."
		}(),
		Priority: 1, StateName: "Discovery",
	}

	ctx, err := o.Memory.BuildContext(task)
	if err != nil {
		ctx = &models.MemoryContext{TaskID: task.ID}
	}
	prompt := o.PromptManager.BuildPrompt(task, *ctx, o.AgentConfig)
	result := o.Provider.Run(task, *ctx, prompt)

	slog.Info("discovery finished", "agent", o.AgentID, "summary", result.Summary)
	o.notify(fmt.Sprintf("🔍 *%s discovery done*\n\n%s", o.AgentID, result.Summary))
	o.gitCommitMetadata(task)
	return 1
}

func (o *Orchestrator) shouldRunWithoutTasks() bool {
	if rt, ok := o.AgentConfig["runtime"].(map[string]any); ok {
		if flag, ok := rt["run_without_tasks"].(bool); ok {
			return flag
		}
	}
	if inst, ok := o.AgentConfig["instruction"].(string); ok && strings.TrimSpace(inst) != "" {
		return true
	}
	return false
}

func (o *Orchestrator) buildPromptOnlyTask() models.Task {
	return models.Task{
		ID:          fmt.Sprintf("prompt-only-%s", o.AgentID),
		Identifier:  fmt.Sprintf("PROMPT-ONLY-%s", strings.ToUpper(o.AgentID)),
		Title:       "Prompt-only autonomous cycle",
		Description: o.PromptManager.PromptOnlyDescription(o.AgentConfig),
		Priority:    5,
		StateName:   "PromptOnly",
		Metadata:    map[string]any{"synthetic": true},
	}
}

func (o *Orchestrator) syncRepo(task models.Task) {
	repoSync, ok := o.AgentConfig["repo_sync"].(map[string]any)
	if !ok {
		return
	}
	enabled, _ := repoSync["enabled"].(bool)
	if !enabled {
		return
	}
	if o.TargetRepoDir == "" || o.TargetRepoDir == "." {
		return
	}

	remote, _ := repoSync["remote"].(string)
	if remote == "" {
		remote = "origin"
	}
	branch, _ := repoSync["branch"].(string)

	o.runGitCommand([]string{"fetch", remote}, "repo_sync.fetch")
	if branch != "" {
		if checkout, _ := repoSync["checkout_branch"].(bool); checkout {
			o.runGitCommand([]string{"checkout", branch}, "repo_sync.checkout")
		}
		pullArgs := []string{"pull", "--ff-only", remote}
		if branch != "" {
			pullArgs = append(pullArgs, branch)
		}
		o.runGitCommand(pullArgs, "repo_sync.pull")
	}
}

func (o *Orchestrator) processTask(task models.Task) bool {
	startedAt := time.Now().UTC()
	slog.Info("processing task", "agent", o.AgentID, "task", task.Identifier, "title", task.Title)

	// HITL Approval check
	if reqApproval, ok := o.AgentConfig["require_approval"].(bool); ok && reqApproval {
		approved, err := o.askForApproval(task)
		if err != nil {
			slog.Error("approval check failed", "agent", o.AgentID, "task", task.Identifier, "error", err)
			return false
		}
		if !approved {
			slog.Info("task rejected by user, aborting processTask", "agent", o.AgentID, "task", task.Identifier)
			o.Memory.RecordEvent(o.AgentID, "task_blocked", task.Identifier, task.Title, map[string]any{"reason": "rejected by user"})
			result := models.ProviderResult{
				Status:  "blocked",
				Summary: "Task rejected by user approval gate.",
			}
			o.finalizeTask(task, result, startedAt, time.Now().UTC(), "Rejected by user approval gate.")
			return false
		}
	}

	o.Memory.RecordEvent(o.AgentID, "task_start", task.Identifier, task.Title, nil)

	var result models.ProviderResult

	func() {
		synthetic := false
		if task.Metadata != nil {
			synthetic, _ = task.Metadata["synthetic"].(bool)
		}

		if !synthetic {
			if err := o.Tracker.MoveToInProgress(task); err != nil {
				slog.Warn("failed to move task to in-progress", "task", task.Identifier, "error", err)
			}
		}

		o.notify(fmt.Sprintf("🏗 *%s started*\n\n[%s](%s) - %s", o.AgentID, task.Identifier, task.URL, task.Title))

		ctx, err := o.Memory.BuildContext(task)
		if err != nil {
			ctx = &models.MemoryContext{TaskID: task.ID}
		}
		prompt := o.PromptManager.BuildPrompt(task, *ctx, o.AgentConfig)

		var watchProc *hooks.WatchProcess
		if o.HookRunner != nil {
			hookCtx := map[string]any{
				"agent_id":        o.AgentID,
				"trigger":         "pre",
				"task_identifier": task.Identifier,
				"task_title":      task.Title,
				"timestamp":       time.Now().UTC().Format(time.RFC3339),
			}
			watchProc, _ = o.HookRunner.SpawnWatchHook(hookCtx)
		}

		result = o.Provider.Run(task, *ctx, prompt)

		if watchProc != nil {
			o.HookRunner.CheckWatchHook(watchProc)
		}
	}()

	finishedAt := time.Now().UTC()

	// Handle panic/exception in the anonymous function - but since Go doesn't
	// have try/except, we check if result is zero-value (empty status)
	if result.Status == "" {
		result = models.ProviderResult{
			Status:    "failed",
			Summary:   "Orchestrator: task processing produced no result",
			RawOutput: "",
		}
	}

	o.finalizeTask(task, result, startedAt, finishedAt, "")

	var eventType string
	switch result.Status {
	case "blocked":
		eventType = "task_blocked"
	case "completed":
		eventType = "task_done"
	default:
		eventType = "task_failed"
	}
	o.Memory.RecordEvent(o.AgentID, eventType, task.Identifier, task.Title, nil)

	if o.HookRunner != nil {
		postCtx := map[string]any{
			"agent_id":        o.AgentID,
			"trigger":         "post",
			"task_identifier": task.Identifier,
			"task_title":      task.Title,
			"timestamp":       time.Now().UTC().Format(time.RFC3339),
			"result_status":   result.Status,
			"result_summary":  result.Summary,
		}
		o.HookRunner.RunPostHooks(postCtx)
	}

	// Notification
	var statusEmoji string
	switch result.Status {
	case "completed":
		statusEmoji = "✅"
	case "blocked":
		statusEmoji = "⚠️"
	default:
		statusEmoji = "❌"
	}
	statusText := strings.ToUpper(result.Status)
	taskLink := task.Identifier
	if task.URL != "" {
		taskLink = fmt.Sprintf("[%s](%s)", task.Identifier, task.URL)
	}
	o.notify(fmt.Sprintf("%s *%s %s*\n\n%s - %s", statusEmoji, o.AgentID, statusText, taskLink, result.Summary))

	slog.Info("task finished",
		"agent", o.AgentID, "task", task.Identifier, "status", result.Status)

	return result.Status == "completed"
}

func (o *Orchestrator) finalizeTask(
	task models.Task,
	result models.ProviderResult,
	startedAt, finishedAt time.Time,
	errorText string,
) {
	providerName := fmt.Sprintf("%T", o.Provider)

	err := o.Memory.SaveRun(o.AgentID, task, providerName, startedAt, finishedAt, result, errorText)
	if err != nil {
		slog.Warn("failed to save run", "error", err)
	}

	// Also record in control-plane DB for cross-agent analytics.
	runMetaJSON, _ := json.Marshal(result.RunMeta)
	_ = controlplane.RecordRun(
		config.CtrlPlaneDBPath(),
		o.AgentID, task.Identifier, task.Title,
		providerName, result.Status, result.Summary,
		string(runMetaJSON),
		startedAt.UTC().Format(time.RFC3339),
		finishedAt.UTC().Format(time.RFC3339),
	)

	err = o.Memory.SaveHandoff(task, result)
	if err != nil {
		slog.Warn("failed to save handoff", "error", err)
	}

	synthetic := false
	if task.Metadata != nil {
		synthetic, _ = task.Metadata["synthetic"].(bool)
	}
	if !synthetic {
		if err := o.Tracker.PublishHandoff(task, result); err != nil {
			slog.Warn("tracker handoff publish failed", "task", task.Identifier, "error", err)
		}
		if err := o.Tracker.MoveAfterResult(task, result); err != nil {
			slog.Warn("tracker state update failed", "task", task.Identifier, "error", err)
		}
	}

	if result.Status == "completed" && !synthetic {
		o.checkAndAdvancePipeline(task, result)
	}

	switch result.Status {
	case "blocked":
		cooldown := o.CooldownMinutesOnFail
		if cooldown < 60 {
			cooldown = 60
		}
		o.Memory.SetCooldown(task.ID, cooldown, result.Summary)
	case "completed":
		o.Memory.ClearCooldown(task.ID)
	default:
		o.Memory.SetCooldown(task.ID, o.CooldownMinutesOnFail, result.Summary)
	}
}

func (o *Orchestrator) sendStartupMessageIfNeeded() {
	today := time.Now().UTC().Format("2006-01-02")
	key := fmt.Sprintf("last_startup_%s", o.AgentID)
	val, err := o.Memory.GetKV(key, "")
	if err == nil && val == today {
		return
	}

	role, _ := o.AgentConfig["role"].(string)
	if role == "" {
		role = o.AgentID
	}
	emoji, _ := o.AgentConfig["emoji"].(string)
	if emoji == "" {
		emoji = "🤖"
	}
	o.notify(fmt.Sprintf("%s *%s ready* 🚀", emoji, role))
	o.Memory.SetKV(key, today)
}

func (o *Orchestrator) gitCommitMetadata(task models.Task) {
	result := o.runGitCommand([]string{"diff", "--cached", "--name-only"}, "metadata.staged")
	if result == "" {
		return // nothing staged, nothing to commit
	}

	branchRes := o.runGitCommand([]string{"rev-parse", "--abbrev-ref", "HEAD"}, "metadata.branch")
	branch := strings.TrimSpace(branchRes)

	msg := fmt.Sprintf("chore(supervisor): update state for %s on %s", task.Identifier, branch)
	o.runGitCommand([]string{"commit", "-m", msg}, "metadata.commit")
}

func (o *Orchestrator) runGitCommand(args []string, context string) string {
	cmd := exec.Command("git", args...)
	if o.TargetRepoDir != "" && o.TargetRepoDir != "." {
		cmd.Dir = o.TargetRepoDir
	}
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		slog.Warn("git command failed",
			"agent", o.AgentID, "context", context,
			"rc", cmd.ProcessState.ExitCode(),
			"stderr", strings.TrimSpace(stderr.String()))
		return ""
	}
	return strings.TrimSpace(stdout.String())
}

func (o *Orchestrator) notify(msg string) {
	if o.notificationFn != nil {
		o.notificationFn(msg)
	}
}

const hexChars = "0123456789abcdef"

func randHex(n int) string {
	b := make([]byte, n)
	for i := range b {
		b[i] = hexChars[(time.Now().UnixNano()+int64(i))%int64(len(hexChars))]
	}
	return string(b)
}

func (o *Orchestrator) askForApproval(task models.Task) (bool, error) {
	cfgDB := config.CtrlPlaneDBPath()
	db, err := sql.Open("sqlite", cfgDB)
	if err != nil {
		return false, fmt.Errorf("open control plane db: %w", err)
	}
	defer db.Close()

	appID := "app_" + randHex(12)
	_, err = db.Exec(`
		INSERT INTO approvals (id, agent_id, task_id, task_identifier, task_title, status)
		VALUES (?, ?, ?, ?, ?, 'pending')`,
		appID, o.AgentID, task.ID, task.Identifier, task.Title)
	if err != nil {
		return false, fmt.Errorf("create approval record: %w", err)
	}

	o.notify(fmt.Sprintf("⚠️ *[Approval Needed]* Agent *%s* is waiting for permission to run task %s: _%s_", o.AgentID, task.Identifier, task.Title))
	slog.Info("task paused waiting for approval", "agent", o.AgentID, "task", task.Identifier, "approval_id", appID)

	timeout := time.After(10 * time.Minute)
	ticker := time.NewTicker(3 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-timeout:
			db.Exec("UPDATE approvals SET status = 'rejected' WHERE id = ?", appID)
			return false, fmt.Errorf("approval timed out after 10 minutes")
		case <-ticker.C:
			var status string
			err := db.QueryRow("SELECT status FROM approvals WHERE id = ?", appID).Scan(&status)
			if err != nil {
				slog.Warn("failed to query approval status", "error", err)
				continue
			}
			if status == "approved" {
				slog.Info("task approval GRANTED", "agent", o.AgentID, "task", task.Identifier)
				return true, nil
			} else if status == "rejected" {
				slog.Info("task approval DENIED", "agent", o.AgentID, "task", task.Identifier)
				return false, nil
			}
		}
	}
}

func (o *Orchestrator) checkAndAdvancePipeline(task models.Task, result models.ProviderResult) {
	cfgDB := config.CtrlPlaneDBPath()
	db, err := sql.Open("sqlite", cfgDB)
	if err != nil {
		slog.Error("pipeline advance: failed to open control plane db", "error", err)
		return
	}
	defer db.Close()

	var runID, pipelineID, status string
	var currentStep int
	err = db.QueryRow(`
		SELECT id, pipeline_id, status, current_step 
		FROM pipeline_runs 
		WHERE task_id = ? AND status = 'running'`, task.ID).Scan(&runID, &pipelineID, &status, &currentStep)
	if err != nil {
		if err != sql.ErrNoRows {
			slog.Error("pipeline advance: query run error", "error", err)
		}
		return
	}

	var stepsJSON string
	err = db.QueryRow("SELECT steps_json FROM pipelines WHERE id = ?", pipelineID).Scan(&stepsJSON)
	if err != nil {
		slog.Error("pipeline advance: query steps error", "error", err)
		return
	}

	var steps []map[string]any
	if err := json.Unmarshal([]byte(stepsJSON), &steps); err != nil {
		slog.Error("pipeline advance: unmarshal steps error", "error", err)
		return
	}

	nextStep := currentStep + 1
	var nextAgentID string
	for _, s := range steps {
		stepVal, _ := s["step"].(float64)
		if int(stepVal) == nextStep {
			nextAgentID, _ = s["agent_id"].(string)
			break
		}
	}

	if nextAgentID == "" {
		_, err = db.Exec("UPDATE pipeline_runs SET status = 'completed', updated_at = CURRENT_TIMESTAMP WHERE id = ?", runID)
		if err != nil {
			slog.Error("pipeline advance: complete run error", "error", err)
			return
		}
		o.notify(fmt.Sprintf("🎉 *[Pipeline Complete]* Run *%s* finished successfully!", runID))
		return
	}

	agentsDir := filepath.Dir(filepath.Dir(filepath.Dir(filepath.Dir(task.ID))))
	nextTasksDir := filepath.Join(agentsDir, nextAgentID, "tasks", "todo")
	os.MkdirAll(nextTasksDir, 0755)

	newFilename := fmt.Sprintf("pl-%s-step-%d.md", runID, nextStep)
	newTaskPath := filepath.Join(nextTasksDir, newFilename)

	newTaskContent := fmt.Sprintf(`---
id: pl-%s-step-%d
title: %s (Pipeline Step %d)
---
### Previous Step Summary (%s)
%s
`, runID, nextStep, task.Title, nextStep, o.AgentID, result.Summary)

	err = os.WriteFile(newTaskPath, []byte(newTaskContent), 0644)
	if err != nil {
		slog.Error("pipeline advance: failed to write task file", "path", newTaskPath, "error", err)
		return
	}

	_, err = db.Exec(`
		UPDATE pipeline_runs 
		SET current_step = ?, task_id = ?, updated_at = CURRENT_TIMESTAMP
		WHERE id = ?`, nextStep, newTaskPath, runID)
	if err != nil {
		slog.Error("pipeline advance: update run error", "error", err)
		return
	}

	o.notify(fmt.Sprintf("🔗 *[Pipeline Step Completed]* Handed off from *%s* to *%s* for step %d.", o.AgentID, nextAgentID, nextStep))
	slog.Info("pipeline advanced", "run", runID, "next_step", nextStep, "next_agent", nextAgentID)
}
