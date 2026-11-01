package controlplane

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strings"

	_ "modernc.org/sqlite"

	"github.com/serifcolakel/agent-control/core/internal/config"
)

var supportedTaskSources = []string{"local", "none"}
var supportedProviders = []string{"cli", "claude", "noop"}

// ControlPlane manages the agent registry, hooks, settings, and secrets
// through a SQLite-backed control-plane database.
type ControlPlane struct {
	projectRoot string
	dbPath      string
	dataDir     string
	db          *sql.DB
}

// NewControlPlane opens (or creates) the control-plane database and runs
// the initial migration.
func NewControlPlane(projectRoot string) (*ControlPlane, error) {
	dataDir := filepath.Join(projectRoot, "core", "data")
	dbPath := filepath.Join(dataDir, "agentctrl.db")

	if err := os.MkdirAll(dataDir, 0755); err != nil {
		return nil, fmt.Errorf("create data dir: %w", err)
	}

	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("open control-plane db: %w", err)
	}
	db.SetMaxOpenConns(1)

	cp := &ControlPlane{
		projectRoot: projectRoot,
		dbPath:      dbPath,
		dataDir:     dataDir,
		db:          db,
	}
	if err := cp.initDB(); err != nil {
		return nil, fmt.Errorf("init control-plane db: %w", err)
	}
	return cp, nil
}

// Close shuts down the database connection.
func (cp *ControlPlane) Close() error {
	return cp.db.Close()
}

// ---------------------------------------------------------------------------
// schema
// ---------------------------------------------------------------------------

func (cp *ControlPlane) initDB() error {
	stmts := []string{
		`CREATE TABLE IF NOT EXISTS agents (
			id TEXT PRIMARY KEY,
			config_json TEXT NOT NULL,
			prompt TEXT NOT NULL DEFAULT '',
			created_at TEXT DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT DEFAULT CURRENT_TIMESTAMP
		)`,
		`CREATE TABLE IF NOT EXISTS meta (
			key TEXT PRIMARY KEY,
			value TEXT NOT NULL
		)`,
		`CREATE TABLE IF NOT EXISTS settings (
			key TEXT PRIMARY KEY,
			value TEXT NOT NULL,
			updated_at TEXT DEFAULT CURRENT_TIMESTAMP
		)`,
		`CREATE TABLE IF NOT EXISTS secrets (
			key TEXT PRIMARY KEY,
			value TEXT NOT NULL,
			updated_at TEXT DEFAULT CURRENT_TIMESTAMP
		)`,
		`CREATE TABLE IF NOT EXISTS hooks (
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
		)`,
		`CREATE TABLE IF NOT EXISTS approvals (
			id TEXT PRIMARY KEY,
			agent_id TEXT NOT NULL,
			task_id TEXT NOT NULL,
			task_identifier TEXT NOT NULL,
			task_title TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT 'pending',
			created_at TEXT DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT DEFAULT CURRENT_TIMESTAMP
		)`,
		`CREATE TABLE IF NOT EXISTS pipelines (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			description TEXT NOT NULL,
			steps_json TEXT NOT NULL,
			created_at TEXT DEFAULT CURRENT_TIMESTAMP
		)`,
		`CREATE TABLE IF NOT EXISTS pipeline_runs (
			id TEXT PRIMARY KEY,
			pipeline_id TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT 'running',
			current_step INTEGER NOT NULL DEFAULT 1,
			task_id TEXT NOT NULL,
			created_at TEXT DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT DEFAULT CURRENT_TIMESTAMP
		)`,
		`CREATE TABLE IF NOT EXISTS runs (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			agent_id TEXT NOT NULL DEFAULT 'unknown',
			task_identifier TEXT NOT NULL,
			task_title TEXT NOT NULL,
			provider TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL,
			summary TEXT NOT NULL DEFAULT '',
			run_meta TEXT NOT NULL DEFAULT '',
			started_at TEXT NOT NULL DEFAULT '',
			finished_at TEXT NOT NULL DEFAULT ''
		)`,
	}
	for _, s := range stmts {
		if _, err := cp.db.Exec(s); err != nil {
			return err
		}
	}
	return cp.migrateFromRegistryIfNeeded()
}

// ---------------------------------------------------------------------------
// slug
// ---------------------------------------------------------------------------

var slugRe = regexp.MustCompile(`[^a-z0-9._-]+`)

func slug(value string) string {
	s := strings.TrimSpace(strings.ToLower(value))
	s = slugRe.ReplaceAllString(s, "-")
	s = regexp.MustCompile(`-+`).ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	if s == "" {
		return "agent"
	}
	return s
}

// ---------------------------------------------------------------------------
// registry migration
// ---------------------------------------------------------------------------

func (cp *ControlPlane) migrateFromRegistryIfNeeded() error {
	var already string
	err := cp.db.QueryRow("SELECT value FROM meta WHERE key='migrated_from_registry'").Scan(&already)
	if err == nil && already == "1" {
		return nil
	}

	var count int
	cp.db.QueryRow("SELECT COUNT(*) FROM agents").Scan(&count)
	if count > 0 {
		return nil
	}
	// DB is empty — nothing to migrate
	return nil
}

// ---------------------------------------------------------------------------
// agent CRUD
// ---------------------------------------------------------------------------

// ListAgents returns all agent configs from the control-plane DB.
func (cp *ControlPlane) ListAgents() ([]map[string]any, error) {
	return cp.listAgentConfigs(), nil
}

func (cp *ControlPlane) listAgentConfigs() []map[string]any {
	rows, err := cp.db.Query("SELECT config_json FROM agents ORDER BY id")
	if err != nil {
		return nil
	}
	defer rows.Close()

	var out []map[string]any
	for rows.Next() {
		var configJSON string
		if err := rows.Scan(&configJSON); err != nil {
			continue
		}
		var m map[string]any
		if json.Unmarshal([]byte(configJSON), &m) == nil {
			out = append(out, m)
		}
	}
	return out
}

// FindAgent returns the config for a single agent, or nil if not found.
func (cp *ControlPlane) FindAgent(agentID string) (map[string]any, error) {
	return cp.find(agentID)
}

func (cp *ControlPlane) find(agentID string) (map[string]any, error) {
	var configJSON string
	err := cp.db.QueryRow(
		"SELECT config_json FROM agents WHERE lower(id)=lower(?)", agentID).Scan(&configJSON)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var m map[string]any
	if err := json.Unmarshal([]byte(configJSON), &m); err != nil {
		return nil, err
	}
	return m, nil
}

func (cp *ControlPlane) defaultAgent(agentID string) map[string]any {
	aid := slug(agentID)
	plistPath := fmt.Sprintf("~/Library/LaunchAgents/com.agentctrl.%s.plist", aid)
	if runtime.GOOS != "darwin" {
		plistPath = fmt.Sprintf("data/agents/%s/service.json", aid)
	}
	return map[string]any{
		"id":                          aid,
		"role":                        strings.Title(aid),
		"emoji":                       "🤖",
		"color":                       "#6366f1",
		"enabled":                     true,
		"type":                        "developer",
		"provider":                    "cli",
		"model":                       "",
		"cli_agent":                   "",
		"instruction":                 "",
		"timeout_seconds":             1200,
		"max_tasks_per_cycle":         1,
		"cooldown_minutes_on_failure": 20,
		"skills":                      []string{},
		"task_source":                 map[string]any{},
		"states":                      map[string]any{},
		"runtime": map[string]any{
			"type":              "golang",
			"working_dir":       ".",
			"run_without_tasks": false,
			"lock":              fmt.Sprintf("core/data/agents/%s/.run.lock", aid),
			"log":               fmt.Sprintf("core/data/agents/%s/%s.log", aid, aid),
			"db":                fmt.Sprintf("core/data/agents/%s/state.db", aid),
			"runner_path":       "",
			"plist":             plistPath,
		},
		"git_config": map[string]any{
			"repo":       "",
			"branch":     "main",
			"target_dir": "",
		},
		"rooms": map[string]any{
			"working": "Workspace",
			"idle":    "Lobby",
			"waiting": "Queue",
		},
		"launchd": map[string]any{
			"label_prefix": "com.agentctrl",
			"mode":         "daemon",
			"keep_alive":   true,
		},
	}
}

// UpsertAgent creates or updates an agent configuration.
func (cp *ControlPlane) UpsertAgent(payload map[string]any) (map[string]any, error) {
	rawID, _ := payload["id"].(string)
	if rawID == "" {
		return nil, fmt.Errorf("id is required")
	}
	aid := slug(rawID)

	current, _ := cp.find(aid)
	if current == nil {
		current = cp.defaultAgent(aid)
	}

	role, _ := payload["role"].(string)
	if role == "" {
		role, _ = current["role"].(string)
	}
	if role == "" {
		role = strings.Title(aid)
	}

	current["id"] = aid
	current["role"] = strings.TrimSpace(role)

	setStr(payload, current, "emoji", "🤖")
	setStr(payload, current, "color", "#6366f1")
	if v, ok := payload["enabled"]; ok {
		current["enabled"] = toBool(v)
	}
	setStr(payload, current, "type", "developer")
	setStr(payload, current, "model", "")

	// instruction / prompt
	if v, ok := payload["instruction"]; ok {
		current["instruction"] = toStr(v)
	} else if v, ok := payload["prompt"]; ok {
		current["instruction"] = toStr(v)
	}

	for _, key := range []string{"timeout_seconds", "max_tasks_per_cycle", "cooldown_minutes_on_failure", "start_interval_seconds"} {
		if v, ok := payload[key]; ok {
			current[key] = toInt(v)
		}
	}

	if skills, ok := payload["skills"].([]any); ok {
		strs := make([]string, 0, len(skills))
		for _, s := range skills {
			strs = append(strs, toStr(s))
		}
		current["skills"] = strs
	}

	// runtime merge
	rt := mergeMap(current, "runtime", cp.defaultAgent(aid)["runtime"].(map[string]any))
	if prt, ok := payload["runtime"].(map[string]any); ok {
		for k, v := range prt {
			rt[k] = v
		}
	}
	current["runtime"] = rt

	// Keep TARGET_REPO_DIR in sync with working_dir
	runtimeEnv, _ := rt["env"].(map[string]any)
	if runtimeEnv == nil {
		runtimeEnv = map[string]any{}
		rt["env"] = runtimeEnv
	}
	workingDir, _ := rt["working_dir"].(string)

	payloadRuntime, _ := payload["runtime"].(map[string]any)
	payloadEnv, _ := payloadRuntime["env"].(map[string]any)

	if _, ok := payloadEnv["TARGET_REPO_DIR"]; !ok {
		runtimeEnv["TARGET_REPO_DIR"] = workingDir
	} else if v, _ := runtimeEnv["TARGET_REPO_DIR"].(string); v == "" {
		runtimeEnv["TARGET_REPO_DIR"] = workingDir
	}

	// task_source
	taskSource := mergeMap(current, "task_source", nil)
	if pts, ok := payload["task_source"].(map[string]any); ok {
		for k, v := range pts {
			taskSource[k] = v
		}
	}
	ttype, _ := taskSource["type"].(string)
	if ttype == "" {
		ttype = "local"
	}
	ttype = strings.ToLower(ttype)
	if !slices.Contains(supportedTaskSources, ttype) {
		return nil, fmt.Errorf("task_source.type must be one of %v", supportedTaskSources)
	}
	taskSource["type"] = ttype
	current["task_source"] = taskSource

	// states
	if st, ok := payload["states"].(map[string]any); ok {
		states := mergeMap(current, "states", nil)
		for k, v := range st {
			states[k] = v
		}
		current["states"] = states
	}

	// rooms
	rooms := mergeMap(current, "rooms", nil)
	if pr, ok := payload["rooms"].(map[string]any); ok {
		for k, v := range pr {
			rooms[k] = v
		}
	}
	current["rooms"] = rooms

	// launchd
	launchd := mergeMap(current, "launchd", nil)
	if pl, ok := payload["launchd"].(map[string]any); ok {
		for k, v := range pl {
			launchd[k] = v
		}
	}
	// validate cron
	if launchd["mode"] == "cron" {
		// TODO: validate cron expression in Phase 5
	}
	current["launchd"] = launchd

	// git_config
	gitConfig := mergeMap(current, "git_config", cp.defaultAgent(aid)["git_config"].(map[string]any))
	if pg, ok := payload["git_config"].(map[string]any); ok {
		for k, v := range pg {
			gitConfig[k] = v
		}
	}
	current["git_config"] = gitConfig

	// auto-clone if working_dir is placeholder
	wd, _ := rt["working_dir"].(string)
	repoURL, _ := gitConfig["repo"].(string)
	if repoURL != "" && (wd == "" || wd == "." || wd == "[Clone from Git...]") {
		targetDir, _ := gitConfig["target_dir"].(string)
		if targetDir == "" {
			targetDir = fmt.Sprintf("data/agents/%s/workspace", aid)
		}
		targetPath := filepath.Join(cp.projectRoot, targetDir)
		// TODO: auto-clone via gitutils (Phase 5)
		slog.Info("[controlplane] auto-clone not yet implemented", "repo", repoURL, "target", targetPath)
	}

	// apply provider
	if err := cp.applyProvider(current, payload); err != nil {
		return nil, err
	}

	// persist
	configJSON, _ := json.Marshal(current)
	_, err := cp.db.Exec(
		`INSERT OR REPLACE INTO agents (id, config_json, prompt, updated_at) VALUES (?, ?, COALESCE((SELECT prompt FROM agents WHERE id=?), ''), CURRENT_TIMESTAMP)`,
		aid, string(configJSON), aid)
	if err != nil {
		return nil, fmt.Errorf("save agent %s: %w", aid, err)
	}

	// handle instruction/prompt save
	promptValue, _ := payload["instruction"].(string)
	if promptValue == "" {
		if v, ok := payload["prompt"]; ok {
			promptValue, _ = v.(string)
		}
	}
	if promptValue != "" {
		cp.SetPrompt(aid, promptValue)
	}

	return current, nil
}

// ---------------------------------------------------------------------------
// provider application
// ---------------------------------------------------------------------------

func (cp *ControlPlane) applyProvider(agent, payload map[string]any) error {
	provider := strings.ToLower(toStr(payload["provider"]))
	if provider == "" {
		provider = strings.ToLower(toStr(agent["provider"]))
	}
	if provider == "" {
		provider = "cli"
	}

	switch provider {
	case "cli":
		return cp.applyCliProvider(agent, payload)
	case "claude", "noop":
		agent["provider"] = provider
		delete(agent, "cli_binary_path")
		rt := ensureRuntime(agent)
		env := ensureRuntimeEnv(rt)
		env["PROVIDER_TYPE"] = provider
		if m, ok := payload["model"]; ok {
			agent["model"] = toStr(m)
			env["PROVIDER_MODEL"] = toStr(m)
		}
		return nil
	default:
		return fmt.Errorf("provider must be one of %v", supportedProviders)
	}
}

func (cp *ControlPlane) applyCliProvider(agent, payload map[string]any) error {
	cliTool := strings.ToLower(toStr(payload["cli_tool"]))

	if cliTool != "" {
		tools, err := config.GetCliTools()
		if err != nil {
			return fmt.Errorf("load cli tools: %w", err)
		}
		var knownIDs []string
		for _, t := range tools {
			knownIDs = append(knownIDs, t.ID)
		}
		if !slices.Contains(knownIDs, cliTool) {
			return fmt.Errorf("cli_tool must be one of %v", knownIDs)
		}
	}

	command, _ := payload["cli_command"].(string)
	cliBinaryPath := strings.TrimSpace(toStr(payload["cli_binary_path"]))
	cliAgent := strings.TrimSpace(toStr(payload["cli_agent"]))

	if command == "" {
		model := strings.TrimSpace(toStr(payload["model"]))
		command = defaultCliCommand(cliTool, model, cliBinaryPath)
	}
	if !strings.Contains(command, "{prompt_file}") {
		return fmt.Errorf("cli_command must include {prompt_file}")
	}

	agent["cli_binary_path"] = cliBinaryPath
	agent["cli_agent"] = cliAgent
	agent["provider"] = "cli"
	rt := ensureRuntime(agent)
	env := ensureRuntimeEnv(rt)
	env["AGENT_CLI_COMMAND"] = command
	env["PROVIDER_TYPE"] = "cli"
	env["CI"] = "1"
	env["GIT_TERMINAL_PROMPT"] = "0"
	env["GH_PROMPT_DISABLED"] = "1"
	if cliAgent != "" {
		env["AGENT_CLI_AGENT"] = cliAgent
	} else {
		delete(env, "AGENT_CLI_AGENT")
	}
	if cliTool != "" {
		env["AGENT_CLI_TOOL"] = cliTool
	}
	if m, ok := payload["model"]; ok {
		ms := toStr(m)
		agent["model"] = ms
		env["AGENT_MODEL"] = ms
		env["PROVIDER_MODEL"] = ms
	}
	return nil
}

func defaultCliCommand(cliTool, model, cliBinaryPath string) string {
	tools, err := config.GetCliTools()
	if err != nil {
		return `cat "{prompt_file}" | codex exec {model_arg} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -`
	}

	if cliTool == "" {
		cliTool = "codex"
	}
	binary := strings.TrimSpace(cliBinaryPath)
	if binary == "" {
		binary = cliTool
	}

	for _, t := range tools {
		if t.ID == cliTool && t.DefaultCmd != "" {
			cmd := t.DefaultCmd
			// Replace bare command name with resolved binary
			if strings.HasPrefix(cmd, cliTool+" ") {
				cmd = `"` + binary + `" ` + cmd[len(cliTool)+1:]
			} else if strings.Contains(cmd, "| "+cliTool+" ") {
				cmd = strings.Replace(cmd, "| "+cliTool+" ", `| "`+binary+`" `, 1)
			} else if cliTool == "opencode" && strings.Contains(cmd, "| opencode run") {
				cmd = strings.Replace(cmd, "| opencode run", `| "`+binary+`" run`, 1)
			}
			return cmd
		}
	}

	return fmt.Sprintf(
		`/bin/cat "{prompt_file}" | "%s" exec {model_arg} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -`,
		binary)
}

func ensureRuntime(agent map[string]any) map[string]any {
	rt, _ := agent["runtime"].(map[string]any)
	if rt == nil {
		rt = map[string]any{}
		agent["runtime"] = rt
	}
	return rt
}

func ensureRuntimeEnv(rt map[string]any) map[string]any {
	env, _ := rt["env"].(map[string]any)
	if env == nil {
		env = map[string]any{}
		rt["env"] = env
	}
	return env
}

// ---------------------------------------------------------------------------
// agent delete / duplicate / rename
// ---------------------------------------------------------------------------

// DeleteAgent removes an agent from the control-plane database and its
// associated prompt file.
func (cp *ControlPlane) DeleteAgent(agentID string) (map[string]any, error) {
	aid := slug(agentID)

	_, err := cp.db.Exec("DELETE FROM agents WHERE id=?", aid)
	if err != nil {
		return nil, err
	}

	// Remove docs if in internal data dir
	internalDocDir := filepath.Join(cp.projectRoot, "core", "data", "agents", aid)
	if d, err := os.Stat(internalDocDir); err == nil && d.IsDir() {
		os.RemoveAll(internalDocDir)
	}

	return map[string]any{"ok": true, "id": aid}, nil
}

// DuplicateAgent clones an existing agent's config with a new ID.
func (cp *ControlPlane) DuplicateAgent(agentID, newID string) (map[string]any, error) {
	aid := slug(agentID)
	current, err := cp.find(aid)
	if err != nil {
		return nil, err
	}
	if current == nil {
		return nil, fmt.Errorf("agent %q not found", aid)
	}

	newAid := newID
	if newAid == "" {
		newAid = aid + "-copy"
		counter := 1
		for {
			existing, _ := cp.find(newAid)
			if existing == nil {
				break
			}
			counter++
			newAid = fmt.Sprintf("%s-copy-%d", aid, counter)
		}
	} else {
		newAid = slug(newAid)
		existing, _ := cp.find(newAid)
		if existing != nil {
			return nil, fmt.Errorf("agent ID %q already exists", newAid)
		}
	}

	// Deep-clone config
	cloneBytes, _ := json.Marshal(current)
	var clone map[string]any
	json.Unmarshal(cloneBytes, &clone)

	clone["id"] = newAid
	if r, _ := clone["role"].(string); r != "" {
		clone["role"] = r + " (Copy)"
	}

	// Replace old agent ID in runtime paths
	if rt, ok := clone["runtime"].(map[string]any); ok {
		for _, key := range []string{"lock", "log", "db", "working_dir", "plist"} {
			if v, ok := rt[key].(string); ok && strings.Contains(v, aid) {
				rt[key] = strings.ReplaceAll(v, aid, newAid)
			}
		}
		if env, ok := rt["env"].(map[string]any); ok {
			for k, v := range env {
				if s, ok := v.(string); ok && strings.Contains(s, aid) {
					env[k] = strings.ReplaceAll(s, aid, newAid)
				}
			}
		}
	}

	// Get prompt
	prompt := ""
	promptData, err := cp.GetPrompt(aid)
	if err == nil {
		prompt, _ = promptData["prompt"].(string)
	}

	// Save new agent
	configJSON, _ := json.Marshal(clone)
	_, err = cp.db.Exec(
		`INSERT OR REPLACE INTO agents (id, config_json, prompt, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)`,
		newAid, string(configJSON), prompt)
	if err != nil {
		return nil, err
	}

	return map[string]any{"ok": true, "id": newAid, "agent": clone}, nil
}

// RenameAgent renames an agent by duplicating to the new ID and deleting the old.
func (cp *ControlPlane) RenameAgent(oldID, newID string) (map[string]any, error) {
	oldAid := slug(oldID)
	newAid := slug(newID)
	if oldAid == newAid {
		return map[string]any{"ok": true, "id": oldAid}, nil
	}

	result, err := cp.DuplicateAgent(oldID, newAid)
	if err != nil {
		return nil, err
	}

	if _, err := cp.DeleteAgent(oldAid); err != nil {
		return nil, err
	}
	return result, nil
}

// ---------------------------------------------------------------------------
// prompt
// ---------------------------------------------------------------------------

// GetPrompt returns the prompt text for an agent.
func (cp *ControlPlane) GetPrompt(agentID string) (map[string]any, error) {
	aid := slug(agentID)
	var prompt string
	err := cp.db.QueryRow("SELECT prompt FROM agents WHERE id=?", aid).Scan(&prompt)
	if err == sql.ErrNoRows {
		return nil, fmt.Errorf("agent %q not found", aid)
	}
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": aid, "prompt": prompt}, nil
}

// SetPrompt updates the prompt text for an agent and writes it to disk.
func (cp *ControlPlane) SetPrompt(agentID, prompt string) (map[string]any, error) {
	aid := slug(agentID)

	res, err := cp.db.Exec(
		"UPDATE agents SET prompt=?, updated_at=CURRENT_TIMESTAMP WHERE id=?", prompt, aid)
	if err != nil {
		return nil, err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return nil, fmt.Errorf("agent %q not found", aid)
	}
	return map[string]any{"ok": true, "id": aid}, nil
}

// ---------------------------------------------------------------------------
// agent docs
// ---------------------------------------------------------------------------

// GetAgentDocs returns the AGENTS.md file for an agent.
func (cp *ControlPlane) GetAgentDocs(agentID string, workingDir string) map[string]any {
	aid := slug(agentID)
	var p string
	if workingDir != "" {
		wd := workingDir
		if !filepath.IsAbs(wd) {
			wd = filepath.Join(cp.projectRoot, wd)
		}
		p = filepath.Join(wd, "AGENTS.md")
	} else {
		p = cp.docsPath(aid)
	}

	content := ""
	exists := false
	if data, err := os.ReadFile(p); err == nil {
		content = string(data)
		exists = true
	}
	return map[string]any{"id": aid, "docs": content, "path": p, "exists": exists}
}

// SetAgentDocs writes the AGENTS.md file for an agent.
func (cp *ControlPlane) SetAgentDocs(agentID, docs string) (map[string]any, error) {
	aid := slug(agentID)
	p := cp.docsPath(aid)
	if strings.TrimSpace(docs) == "" {
		return map[string]any{"ok": true, "id": aid, "path": p, "skipped": true}, nil
	}
	os.MkdirAll(filepath.Dir(p), 0755)
	if err := os.WriteFile(p, []byte(docs), 0644); err != nil {
		return nil, err
	}
	return map[string]any{"ok": true, "id": aid, "path": p}, nil
}

func (cp *ControlPlane) docsPath(agentID string) string {
	aid := slug(agentID)
	agent, _ := cp.find(aid)
	if agent != nil {
		if rt, ok := agent["runtime"].(map[string]any); ok {
			if wd, ok := rt["working_dir"].(string); ok && wd != "" {
				base := wd
				if !filepath.IsAbs(base) {
					base = filepath.Join(cp.projectRoot, base)
				}
				return filepath.Join(base, "AGENTS.md")
			}
		}
	}
	return filepath.Join(cp.projectRoot, "core", "data", "agents", aid, "AGENTS.md")
}

// ---------------------------------------------------------------------------
// tasks
// ---------------------------------------------------------------------------

// ListTasks enumerates local task files for an agent.
func (cp *ControlPlane) ListTasks(agentID, source string) (map[string]any, error) {
	aid := slug(agentID)
	agent, err := cp.find(aid)
	if err != nil {
		return nil, err
	}
	if agent == nil {
		return nil, fmt.Errorf("agent %q not found", aid)
	}

	taskSource := source
	if taskSource == "" {
		if ts, ok := agent["task_source"].(map[string]any); ok {
			if t, ok := ts["type"].(string); ok {
				taskSource = t
			}
		}
	}
	taskSource = strings.ToLower(taskSource)
	if taskSource == "" {
		taskSource = "local"
	}

	if taskSource == "local" {
		tasksDir := "data/agents/" + aid + "/tasks"
		if ts, ok := agent["task_source"].(map[string]any); ok {
			if p, ok := ts["path"].(string); ok && p != "" {
				tasksDir = p
			}
		}
		base := filepath.Join(cp.projectRoot, tasksDir)
		os.MkdirAll(base, 0755)

		entries, err := os.ReadDir(base)
		if err != nil {
			return map[string]any{"source": "local", "items": []any{}}, nil
		}

		var items []map[string]any
		for _, e := range entries {
			if !e.IsDir() && filepath.Ext(e.Name()) == ".md" {
				stem := strings.TrimSuffix(e.Name(), ".md")
				items = append(items, map[string]any{
					"id":    stem,
					"title": strings.ReplaceAll(stem, "-", " "),
					"state": "local",
					"path":  filepath.Join(base, e.Name()),
				})
			}
		}
		return map[string]any{"source": "local", "items": items}, nil
	}

	return map[string]any{"source": taskSource, "items": []any{}}, nil
}

// ListDirectories lists directory contents for the office UI.
func (cp *ControlPlane) ListDirectories(reqPath string) (map[string]any, error) {
	var p string
	if reqPath != "" {
		p = reqPath
		if !filepath.IsAbs(p) {
			p = filepath.Join(cp.projectRoot, p)
		}
	} else {
		p = cp.projectRoot
	}
	p, err := filepath.Abs(p)
	if err != nil {
		return nil, fmt.Errorf("resolve path: %w", err)
	}

	entries, err := os.ReadDir(p)
	if err != nil {
		return nil, fmt.Errorf("directory not found: %s", p)
	}

	var items []map[string]any
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), ".") {
			continue
		}
		items = append(items, map[string]any{
			"name":   e.Name(),
			"path":   filepath.Join(p, e.Name()),
			"is_dir": e.IsDir(),
		})
	}

	parent := filepath.Dir(p)
	if parent == p {
		parent = ""
	}
	return map[string]any{
		"path":   p,
		"parent": parent,
		"items":  items,
	}, nil
}

// ---------------------------------------------------------------------------
// settings
// ---------------------------------------------------------------------------

// GetSettings returns all settings key-value pairs.
func (cp *ControlPlane) GetSettings() (map[string]any, error) {
	rows, err := cp.db.Query("SELECT key, value FROM settings ORDER BY key")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := map[string]string{}
	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err == nil {
			items[k] = v
		}
	}
	return map[string]any{"items": items}, nil
}

// SetSettings upserts multiple settings key-value pairs.
func (cp *ControlPlane) SetSettings(payload map[string]any) (map[string]any, error) {
	for k, v := range payload {
		_, err := cp.db.Exec(
			`INSERT OR REPLACE INTO settings(key, value, updated_at) VALUES(?, ?, CURRENT_TIMESTAMP)`,
			k, toStr(v))
		if err != nil {
			return nil, err
		}
	}
	return cp.GetSettings()
}

// ---------------------------------------------------------------------------
// secrets
// ---------------------------------------------------------------------------

// GetSecrets returns all secrets with optional masking.
func (cp *ControlPlane) GetSecrets(reveal bool) (map[string]any, error) {
	rows, err := cp.db.Query("SELECT key, value FROM secrets ORDER BY key")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := map[string]string{}
	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err == nil {
			if !reveal {
				l := min(len(v), 12)
				if l < 4 {
					l = 4
				}
				v = strings.Repeat("*", l)
			}
			items[k] = v
		}
	}
	return map[string]any{"items": items}, nil
}

// SetSecrets upserts multiple secrets.
func (cp *ControlPlane) SetSecrets(payload map[string]any) (map[string]any, error) {
	for k, v := range payload {
		_, err := cp.db.Exec(
			`INSERT OR REPLACE INTO secrets(key, value, updated_at) VALUES(?, ?, CURRENT_TIMESTAMP)`,
			k, toStr(v))
		if err != nil {
			return nil, err
		}
	}
	return map[string]any{"ok": true}, nil
}

// ---------------------------------------------------------------------------
// hooks CRUD
// ---------------------------------------------------------------------------

// listHooksRow represents a row from the hooks table.
type listHooksRow struct {
	ID          string
	AgentID     string
	Trigger     string
	HookType    string
	Command     string
	URL         string
	HeadersJSON string
	Timeout     int
	Enabled     bool
	AbortOnFail bool
	CreatedAt   string
	UpdatedAt   string
}

func scanHook(scanner interface{ Scan(...any) error }) (*listHooksRow, error) {
	var h listHooksRow
	var enabled, abortOnFail int
	err := scanner.Scan(&h.ID, &h.AgentID, &h.Trigger, &h.HookType,
		&h.Command, &h.URL, &h.HeadersJSON, &h.Timeout,
		&enabled, &abortOnFail, &h.CreatedAt, &h.UpdatedAt)
	if err != nil {
		return nil, err
	}
	h.Enabled = enabled != 0
	h.AbortOnFail = abortOnFail != 0
	return &h, nil
}

func hookToMap(h *listHooksRow) map[string]any {
	return map[string]any{
		"id":            h.ID,
		"agent_id":      h.AgentID,
		"trigger":       h.Trigger,
		"hook_type":     h.HookType,
		"command":       h.Command,
		"url":           h.URL,
		"headers_json":  h.HeadersJSON,
		"timeout":       h.Timeout,
		"enabled":       h.Enabled,
		"abort_on_fail": h.AbortOnFail,
		"created_at":    h.CreatedAt,
		"updated_at":    h.UpdatedAt,
	}
}

// ListHooks returns all hooks, optionally filtered by agent ID.
func (cp *ControlPlane) ListHooks(agentID string) ([]map[string]any, error) {
	var rows *sql.Rows
	var err error
	if agentID != "" {
		rows, err = cp.db.Query(
			"SELECT * FROM hooks WHERE agent_id=? ORDER BY id", agentID)
	} else {
		rows, err = cp.db.Query("SELECT * FROM hooks ORDER BY id")
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []map[string]any
	for rows.Next() {
		h, err := scanHook(rows)
		if err != nil {
			continue
		}
		out = append(out, hookToMap(h))
	}
	return out, nil
}

// GetHook returns a single hook by ID.
func (cp *ControlPlane) GetHook(hookID string) (map[string]any, error) {
	row := cp.db.QueryRow("SELECT * FROM hooks WHERE id=?", hookID)
	h, err := scanHook(row)
	if err == sql.ErrNoRows {
		return nil, fmt.Errorf("hook %q not found", hookID)
	}
	if err != nil {
		return nil, err
	}
	return hookToMap(h), nil
}

// UpsertHook creates or updates a hook for an agent.
func (cp *ControlPlane) UpsertHook(payload map[string]any) (map[string]any, error) {
	rawID, _ := payload["id"].(string)
	hookID := slug(rawID)
	if hookID == "" {
		hookID = "hook-" + randHex(8)
	}

	agentID, _ := payload["agent_id"].(string)
	if agentID == "" {
		return nil, fmt.Errorf("agent_id is required")
	}
	trigger, _ := payload["trigger"].(string)
	if trigger == "" {
		trigger = "pre"
	}
	hookType, _ := payload["hook_type"].(string)
	if hookType == "" {
		hookType = "command"
	}

	// Check for duplicate trigger per agent
	var existingID string
	err := cp.db.QueryRow(
		"SELECT id FROM hooks WHERE agent_id=? AND trigger=? AND id!=?",
		agentID, trigger, hookID).Scan(&existingID)
	if err == nil {
		return nil, fmt.Errorf(
			"agent %q already has a %q hook (id=%s). Only one hook per trigger type is allowed",
			agentID, trigger, existingID)
	}

	_, err = cp.db.Exec(
		`INSERT OR REPLACE INTO hooks
			(id, agent_id, trigger, hook_type, command, url, headers_json,
			 timeout, enabled, abort_on_fail, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
		hookID, agentID, trigger, hookType,
		toStr(payload["command"]),
		toStr(payload["url"]),
		toStr(payload["headers_json"]),
		toInt(payload["timeout"]),
		boolInt(payload["enabled"], true),
		boolInt(payload["abort_on_fail"], false),
	)
	if err != nil {
		return nil, err
	}
	return cp.GetHook(hookID)
}

// DeleteHook removes a hook by ID.
func (cp *ControlPlane) DeleteHook(hookID string) (map[string]any, error) {
	_, err := cp.db.Exec("DELETE FROM hooks WHERE id=?", hookID)
	if err != nil {
		return nil, err
	}
	return map[string]any{"ok": true}, nil
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

func mergeMap(parent map[string]any, key string, defaults map[string]any) map[string]any {
	m, _ := parent[key].(map[string]any)
	if m == nil {
		m = map[string]any{}
	}
	if defaults != nil {
		out := map[string]any{}
		for k, v := range defaults {
			out[k] = v
		}
		for k, v := range m {
			out[k] = v
		}
		return out
	}
	return m
}

func setStr(src, dst map[string]any, key, fallback string) {
	if v, ok := src[key]; ok {
		dst[key] = toStr(v)
	}
}

func toStr(v any) string {
	if v == nil {
		return ""
	}
	if s, ok := v.(string); ok {
		return s
	}
	return fmt.Sprint(v)
}

func toInt(v any) int {
	switch x := v.(type) {
	case int:
		return x
	case float64:
		return int(x)
	case string:
		// ignore parse errors, just return 0
		return 0
	default:
		return 0
	}
}

func toBool(v any) bool {
	switch x := v.(type) {
	case bool:
		return x
	case string:
		return x == "1" || strings.EqualFold(x, "true") || strings.EqualFold(x, "yes") || strings.EqualFold(x, "on")
	default:
		return false
	}
}

func boolInt(v any, defaultVal bool) int {
	if v == nil {
		if defaultVal {
			return 1
		}
		return 0
	}
	if toBool(v) {
		return 1
	}
	return 0
}

const hexChars = "0123456789abcdef"

func randHex(n int) string {
	b := make([]byte, n)
	for i := range b {
		b[i] = hexChars[(os.Getpid()+i)%len(hexChars)]
	}
	return string(b)
}

// --- approvals ---

func (cp *ControlPlane) CreateApproval(agentID, taskID, taskIdent, taskTitle string) (string, error) {
	id := "app_" + randHex(12)
	_, err := cp.db.Exec(`
		INSERT INTO approvals (id, agent_id, task_id, task_identifier, task_title, status)
		VALUES (?, ?, ?, ?, ?, 'pending')`,
		id, agentID, taskID, taskIdent, taskTitle)
	if err != nil {
		return "", err
	}
	return id, nil
}

func (cp *ControlPlane) GetPendingApprovals() ([]map[string]any, error) {
	rows, err := cp.db.Query(`
		SELECT id, agent_id, task_id, task_identifier, task_title, status, created_at
		FROM approvals WHERE status = 'pending' ORDER BY created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []map[string]any
	for rows.Next() {
		var id, agentID, taskID, taskIdent, taskTitle, status, createdAt string
		if err := rows.Scan(&id, &agentID, &taskID, &taskIdent, &taskTitle, &status, &createdAt); err == nil {
			out = append(out, map[string]any{
				"id":              id,
				"agent_id":        agentID,
				"task_id":         taskID,
				"task_identifier": taskIdent,
				"task_title":      taskTitle,
				"status":          status,
				"created_at":      createdAt,
			})
		}
	}
	return out, nil
}

func (cp *ControlPlane) RespondToApproval(approvalID, action string) error {
	status := "pending"
	if action == "approve" {
		status = "approved"
	} else if action == "reject" {
		status = "rejected"
	} else {
		return fmt.Errorf("invalid action: %s", action)
	}

	_, err := cp.db.Exec(`
		UPDATE approvals SET status = ?, updated_at = CURRENT_TIMESTAMP
		WHERE id = ?`, status, approvalID)
	return err
}

func (cp *ControlPlane) CheckApprovalStatus(approvalID string) (string, error) {
	var status string
	err := cp.db.QueryRow("SELECT status FROM approvals WHERE id = ?", approvalID).Scan(&status)
	if err != nil {
		return "", err
	}
	return status, nil
}

// --- pipelines ---

func (cp *ControlPlane) CreatePipeline(name, description string, steps []map[string]any) (string, error) {
	id := "pl_" + randHex(12)
	stepsJSON, err := json.Marshal(steps)
	if err != nil {
		return "", err
	}
	_, err = cp.db.Exec(`
		INSERT INTO pipelines (id, name, description, steps_json)
		VALUES (?, ?, ?, ?)`,
		id, name, description, string(stepsJSON))
	if err != nil {
		return "", err
	}
	return id, nil
}

func (cp *ControlPlane) CreatePipelineRun(pipelineID, taskID string) (string, error) {
	id := "pr_" + randHex(12)
	_, err := cp.db.Exec(`
		INSERT INTO pipeline_runs (id, pipeline_id, status, current_step, task_id)
		VALUES (?, ?, 'running', 1, ?)`,
		id, pipelineID, taskID)
	if err != nil {
		return "", err
	}
	return id, nil
}

func (cp *ControlPlane) GetActivePipelineRun(taskID string) (map[string]any, error) {
	var runID, pipelineID, status string
	var currentStep int
	err := cp.db.QueryRow(`
		SELECT id, pipeline_id, status, current_step 
		FROM pipeline_runs 
		WHERE task_id = ? AND status = 'running'`, taskID).Scan(&runID, &pipelineID, &status, &currentStep)
	if err != nil {
		if err == sql.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}

	var stepsJSON string
	err = cp.db.QueryRow("SELECT steps_json FROM pipelines WHERE id = ?", pipelineID).Scan(&stepsJSON)
	if err != nil {
		return nil, err
	}

	return map[string]any{
		"id":           runID,
		"pipeline_id":  pipelineID,
		"status":       status,
		"current_step": currentStep,
		"steps_json":   stepsJSON,
	}, nil
}

func (cp *ControlPlane) AdvancePipelineRun(runID string, nextStep int, newTaskID string) error {
	_, err := cp.db.Exec(`
		UPDATE pipeline_runs 
		SET current_step = ?, task_id = ?, updated_at = CURRENT_TIMESTAMP
		WHERE id = ?`, nextStep, newTaskID, runID)
	return err
}

func (cp *ControlPlane) CompletePipelineRun(runID string, status string) error {
	_, err := cp.db.Exec(`
		UPDATE pipeline_runs 
		SET status = ?, updated_at = CURRENT_TIMESTAMP
		WHERE id = ?`, status, runID)
	return err
}

// RecordRun saves agent execution metadata into the control-plane runs table
// so analytics can aggregate across all agents without scanning per-agent state DBs.
func RecordRun(dbPath string, agentID, taskIdentifier, taskTitle, provider, status, summary, runMetaJSON, startedAt, finishedAt string) error {
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return err
	}
	defer db.Close()
	_, err = db.Exec(
		`INSERT INTO runs(agent_id, task_identifier, task_title, provider, status, summary, run_meta, started_at, finished_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		agentID, taskIdentifier, taskTitle, provider, status, summary, runMetaJSON, startedAt, finishedAt,
	)
	return err
}
