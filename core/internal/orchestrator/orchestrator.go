package orchestrator

import (
	"bytes"
	"fmt"
	"log/slog"
	"os/exec"
	"strings"
	"time"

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
