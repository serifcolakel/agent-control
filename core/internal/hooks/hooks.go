package hooks

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/exec"
	"time"

	_ "modernc.org/sqlite"

	"github.com/serifcolakel/agent-control/core/internal/models"
)

// HookRunner loads enabled hooks from a SQLite connections (control-plane DB)
// and executes them by trigger type.
type HookRunner struct {
	dbPath     string
	agentID    string
	workingDir string
	agentEnv   map[string]string
	db         *sql.DB
}

func NewHookRunner(dbPath, agentID, workingDir string, agentEnv map[string]string) (*HookRunner, error) {
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("open hooks db %s: %w", dbPath, err)
	}
	db.SetMaxOpenConns(1)

	r := &HookRunner{
		dbPath:     dbPath,
		agentID:    agentID,
		workingDir: workingDir,
		agentEnv:   agentEnv,
		db:         db,
	}
	if err := r.ensureTable(); err != nil {
		return nil, err
	}
	return r, nil
}

func (r *HookRunner) Close() error {
	return r.db.Close()
}

func (r *HookRunner) ensureTable() error {
	_, err := r.db.Exec(`CREATE TABLE IF NOT EXISTS hooks (
		id TEXT PRIMARY KEY,
		agent_id TEXT NOT NULL,
		trigger TEXT NOT NULL DEFAULT 'pre',
		hook_type TEXT NOT NULL DEFAULT 'command',
		command TEXT NOT NULL DEFAULT '',
		url TEXT NOT NULL DEFAULT '',
		headers_json TEXT NOT NULL DEFAULT '{}',
		timeout INTEGER NOT NULL DEFAULT 30,
		enabled INTEGER NOT NULL DEFAULT 1,
		abort_on_fail INTEGER NOT NULL DEFAULT 0,
		created_at TEXT DEFAULT CURRENT_TIMESTAMP,
		updated_at TEXT DEFAULT CURRENT_TIMESTAMP
	)`)
	return err
}

func (r *HookRunner) loadHooks(trigger string) ([]models.Hook, error) {
	rows, err := r.db.Query(
		`SELECT id, agent_id, trigger, hook_type, command, url, headers_json,
		 timeout, enabled, abort_on_fail, created_at, updated_at
		 FROM hooks WHERE agent_id=? AND trigger=? AND enabled=1 ORDER BY id`,
		r.agentID, trigger)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var hooks []models.Hook
	for rows.Next() {
		var h models.Hook
		var enabled, abortOnFail int
		if err := rows.Scan(&h.ID, &h.AgentID, &h.Trigger, &h.HookType,
			&h.Command, &h.URL, &h.HeadersJSON, &h.Timeout,
			&enabled, &abortOnFail, &h.CreatedAt, &h.UpdatedAt); err != nil {
			continue
		}
		h.Enabled = enabled != 0
		h.AbortOnFail = abortOnFail != 0
		hooks = append(hooks, h)
	}
	return hooks, nil
}

func (r *HookRunner) buildHookEnv(context map[string]any) []string {
	env := os.Environ()
	ctxJSON, _ := json.Marshal(context)
	env = append(env, "SUPERVISOR_HOOK_CONTEXT_JSON="+string(ctxJSON))
	for k, v := range r.agentEnv {
		env = append(env, k+"="+v)
	}
	return env
}

func (r *HookRunner) runCommandHook(hook models.Hook, context map[string]any) models.HookResult {
	env := r.buildHookEnv(context)
	cmd := exec.Command("/bin/sh", "-lc", hook.Command)
	cmd.Env = env
	cmd.Dir = r.workingDir

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	done := make(chan error, 1)
	go func() {
		if err := cmd.Start(); err != nil {
			done <- err
			return
		}
		done <- cmd.Wait()
	}()

	select {
	case <-time.After(time.Duration(hook.Timeout) * time.Second):
		cmd.Process.Kill()
		return models.HookResult{
			Success: false,
			Output:  stdout.String() + stderr.String(),
			Error:   fmt.Sprintf("Command timed out after %ds", hook.Timeout),
		}
	case err := <-done:
		if err != nil {
			return models.HookResult{
				Success: false,
				Output:  stdout.String() + stderr.String(),
				Error:   err.Error(),
			}
		}
		return models.HookResult{
			Success: true,
			Output:  stdout.String() + stderr.String(),
		}
	}
}

func (r *HookRunner) runWebhookHook(hook models.Hook, context map[string]any) models.HookResult {
	body, _ := json.Marshal(context)

	var headers map[string]string
	if hook.HeadersJSON != "" {
		json.Unmarshal([]byte(hook.HeadersJSON), &headers)
	}
	if headers == nil {
		headers = map[string]string{}
	}
	if _, ok := headers["Content-Type"]; !ok {
		headers["Content-Type"] = "application/json"
	}

	req, err := http.NewRequest("POST", hook.URL, bytes.NewReader(body))
	if err != nil {
		return models.HookResult{Success: false, Error: err.Error()}
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}

	client := &http.Client{Timeout: time.Duration(hook.Timeout) * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return models.HookResult{Success: false, Error: err.Error()}
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 1024*1024))
	success := resp.StatusCode >= 200 && resp.StatusCode < 300
	return models.HookResult{
		Success: success,
		Output:  string(respBody),
	}
}

func (r *HookRunner) executeHook(hook models.Hook, context map[string]any) models.HookResult {
	slog.Info("executing hook", "trigger", hook.Trigger, "id", hook.ID, "type", hook.HookType, "agent", r.agentID)

	var result models.HookResult
	if hook.HookType == "webhook" {
		result = r.runWebhookHook(hook, context)
	} else {
		result = r.runCommandHook(hook, context)
	}

	slog.Info("hook finished",
		"id", hook.ID, "success", result.Success,
		"output", result.Output, "error", result.Error)
	return result
}

// RunPreHooks executes all enabled pre-hooks. Returns the first abort result
// or the first failure if abort_on_fail is set, otherwise a success result.
func (r *HookRunner) RunPreHooks(context map[string]any) models.HookResult {
	hooks, err := r.loadHooks("pre")
	if err != nil || len(hooks) == 0 {
		return models.HookResult{Success: true}
	}
	var firstFailure *models.HookResult
	for _, hook := range hooks {
		result := r.executeHook(hook, context)
		if !result.Success {
			if hook.AbortOnFail {
				return result
			}
			if firstFailure == nil {
				firstFailure = &result
			}
		}
	}
	if firstFailure != nil {
		return *firstFailure
	}
	return models.HookResult{Success: true}
}

// RunPostHooks executes all enabled post-hooks.
func (r *HookRunner) RunPostHooks(context map[string]any) []models.HookResult {
	hooks, err := r.loadHooks("post")
	if err != nil {
		return nil
	}
	var results []models.HookResult
	for _, hook := range hooks {
		results = append(results, r.executeHook(hook, context))
	}
	return results
}

// SpawnWatchHook starts a watch hook in the background and returns its process.
func (r *HookRunner) SpawnWatchHook(context map[string]any) (*WatchProcess, error) {
	hooks, err := r.loadHooks("watch")
	if err != nil || len(hooks) == 0 {
		return nil, nil
	}
	hook := hooks[0]

	env := r.buildHookEnv(context)
	cmd := exec.Command("/bin/sh", "-lc", hook.Command)
	cmd.Env = env
	cmd.Dir = r.workingDir

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	if err := cmd.Start(); err != nil {
		slog.Error("failed to spawn watch hook", "error", err)
		return nil, nil
	}

	return &WatchProcess{Cmd: cmd, Stdout: &stdout, Stderr: &stderr}, nil
}

// WatchProcess wraps a running watch hook process.
type WatchProcess struct {
	Cmd    *exec.Cmd
	Stdout *bytes.Buffer
	Stderr *bytes.Buffer
}

// CheckWatchHook waits for the watch process to finish and returns the result.
func (r *HookRunner) CheckWatchHook(wp *WatchProcess) models.HookResult {
	if wp == nil || wp.Cmd == nil {
		return models.HookResult{Success: true}
	}

	done := make(chan error, 1)
	go func() {
		done <- wp.Cmd.Wait()
	}()

	select {
	case <-time.After(5 * time.Second):
		return models.HookResult{
			Success: false,
			Output:  wp.Stdout.String() + wp.Stderr.String(),
			Error:   "Watch hook still running after check",
		}
	case <-done:
		output := wp.Stdout.String() + wp.Stderr.String()
		return models.HookResult{
			Success: wp.Cmd.ProcessState.ExitCode() == 0,
			Output:  output,
		}
	}
}

// RunErrorHooks executes all enabled error-hooks.
func (r *HookRunner) RunErrorHooks(context map[string]any) []models.HookResult {
	hooks, err := r.loadHooks("error")
	if err != nil {
		return nil
	}
	var results []models.HookResult
	for _, hook := range hooks {
		results = append(results, r.executeHook(hook, context))
	}
	return results
}

// Ensure compile-time interface check
var _ = (*HookRunner)(nil)
