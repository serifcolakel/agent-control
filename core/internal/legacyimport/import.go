package legacyimport

import (
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

var legacyFolders = []string{
	"po-analysis", "dev", "agent-office", "review",
	"reviewer-agent", "tester-agent",
}

// ImportResult holds the result of a legacy import operation.
type ImportResult struct {
	OK       bool             `json:"ok"`
	Imported []map[string]any `json:"imported"`
	Skipped  []map[string]any `json:"skipped"`
	Count    int              `json:"count"`
}

// Upserter is an interface for the control plane's UpsertAgent method.
type Upserter interface {
	UpsertAgent(payload map[string]any) (map[string]any, error)
}

// ImportLegacyFolders imports legacy agent folders into the control plane.
func ImportLegacyFolders(controlPlane Upserter, projectRoot string, include []string) ImportResult {
	wanted := include
	if wanted == nil {
		wanted = legacyFolders
	}

	result := ImportResult{OK: true}

	for _, name := range wanted {
		folder := filepath.Join(projectRoot, name)
		if info, err := os.Stat(folder); err != nil || !info.IsDir() {
			result.Skipped = append(result.Skipped, map[string]any{
				"folder": name, "reason": "missing",
			})
			continue
		}

		env := parseEnvFile(filepath.Join(folder, ".env"))
		payload := buildPayload(name, env)

		agent, err := controlPlane.UpsertAgent(payload)
		if err != nil {
			result.Skipped = append(result.Skipped, map[string]any{
				"folder": name, "reason": err.Error(),
			})
			continue
		}
		result.Imported = append(result.Imported, map[string]any{
			"folder": name, "agent_id": agent["id"],
		})
	}

	result.Count = len(result.Imported)
	return result
}

func parseEnvFile(path string) map[string]string {
	out := map[string]string{}
	data, err := os.ReadFile(path)
	if err != nil {
		return out
	}
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") || !strings.Contains(line, "=") {
			continue
		}
		parts := strings.SplitN(line, "=", 2)
		if len(parts) == 2 {
			out[strings.TrimSpace(parts[0])] = strings.Trim(strings.TrimSpace(parts[1]), `"'`)
		}
	}
	return out
}

func cliToolFromCommand(cmd string) (string, string) {
	low := strings.TrimSpace(strings.ToLower(cmd))
	if low == "" {
		return "codex", "codex"
	}
	tokens := strings.Fields(low)
	for _, t := range []string{"codex", "claude", "opencode", "gemini", "copilot"} {
		for _, tok := range tokens {
			if tok == t {
				return t, cmd
			}
		}
	}
	for _, t := range []string{"codex", "claude", "opencode", "gemini", "copilot"} {
		if strings.HasPrefix(low, t+" ") || low == t {
			return t, cmd
		}
	}
	return "codex", cmd
}

func buildPayload(folder string, env map[string]string) map[string]any {
	aid := filepath.Base(folder)
	role := strings.ReplaceAll(aid, "-", " ")
	role = strings.Title(role)

	provider := strings.ToLower(strings.TrimSpace(env["PROVIDER_TYPE"]))
	if provider == "" {
		provider = "cli"
	}
	model := strings.TrimSpace(env["PROVIDER_MODEL"])
	timeout := 1200
	if v := strings.TrimSpace(env["SUPERVISOR_CLI_TIMEOUT_SECONDS"]); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			timeout = n
		}
	}

	cmd := env["SUPERVISOR_CLI_COMMAND"]
	if cmd == "" {
		cmd = env["AGENT_CLI_COMMAND"]
	}
	cliTool, cliCommand := cliToolFromCommand(cmd)

	taskSourceType := strings.TrimSpace(strings.ToLower(env["TRACKER_TYPE"]))
	if taskSourceType == "file" {
		taskSourceType = "local"
	}
	if taskSourceType != "local" && taskSourceType != "none" {
		taskSourceType = "local"
	}

	maxTasks := 1
	if v := strings.TrimSpace(env["MAX_TASKS_PER_CYCLE"]); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			maxTasks = n
		}
	}
	cooldown := 20
	if v := strings.TrimSpace(env["COOLDOWN_MINUTES_ON_FAILURE"]); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			cooldown = n
		}
	}

	linearTeam := env["LINEAR_TEAM_NAME"]
	if linearTeam == "" {
		linearTeam = "Fonyx"
	}
	targetRepoDir := env["TARGET_REPO_DIR"]
	if targetRepoDir == "" {
		targetRepoDir = "."
	}

	payload := map[string]any{
		"id":                          aid,
		"role":                        role,
		"provider":                    provider,
		"model":                       model,
		"timeout_seconds":             timeout,
		"max_tasks_per_cycle":         maxTasks,
		"cooldown_minutes_on_failure": cooldown,
		"task_source": map[string]any{
			"type": taskSourceType,
		},
		"runtime": map[string]any{
			"working_dir": ".",
			"lock":        fmt.Sprintf("data/agents/%s/.run.lock", aid),
			"log":         fmt.Sprintf("data/agents/%s/%s.log", aid, aid),
			"db":          fmt.Sprintf("data/agents/%s/state.db", aid),
			"runner_path": "runner.py",
			"python_bin":  "/usr/bin/python3",
			"env": map[string]any{
				"LINEAR_TEAM_NAME": linearTeam,
				"TARGET_REPO_DIR":  targetRepoDir,
			},
		},
		"states": map[string]any{
			"backlog":              envVal(env, "LINEAR_STATE_BACKLOG", "Backlog"),
			"todo":                 envVal(env, "LINEAR_STATE_TODO", "Todo"),
			"analysis_todo":        envVal(env, "LINEAR_STATE_ANALYSIS_TODO", "Analysis · Todo"),
			"analysis_in_progress": envVal(env, "LINEAR_STATE_ANALYSIS_IN_PROGRESS", "Analysis · In Progress"),
			"dev_in_progress":      envVal(env, "LINEAR_STATE_DEV_IN_PROGRESS", "Dev · In Progress"),
			"review_in_progress":   envVal(env, "LINEAR_STATE_REVIEW_IN_PROGRESS", "Review · In Review"),
			"qa_in_testing":        envVal(env, "LINEAR_STATE_QA_IN_PROGRESS", "QA · In Testing"),
			"done":                 envVal(env, "LINEAR_STATE_DONE", "Done"),
		},
		"launchd": map[string]any{
			"label_prefix": "com.agentctrl",
			"mode":         "daemon",
			"keep_alive":   true,
		},
	}

	if provider == "cli" {
		payload["cli_tool"] = cliTool
		if cliCommand != "" {
			payload["cli_command"] = cliCommand
		}
	}

	if taskSourceType == "local" {
		tasksDir := env["TASKS_DIR"]
		if tasksDir == "" {
			tasksDir = fmt.Sprintf("data/agents/%s/tasks", aid)
		}
		payload["task_source"].(map[string]any)["path"] = tasksDir
	}

	return payload
}

func envVal(env map[string]string, key, def string) string {
	if v, ok := env[key]; ok && v != "" {
		return v
	}
	return def
}
