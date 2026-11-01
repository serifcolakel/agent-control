package config

import (
	"bufio"
	"database/sql"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"

	_ "modernc.org/sqlite"
)

// ---------------------------------------------------------------------------
// Path resolution (lazy, once)
// ---------------------------------------------------------------------------

var (
	projectRoot    string
	ctrlPlaneDB    string
	cliToolsCfgPth string
	pathOnce       sync.Once
)

func ensurePaths() {
	pathOnce.Do(func() {
		// Try executable's own location first (works when CWD != project root)
		startDirs := []string{}
		if exe, err := os.Executable(); err == nil {
			startDirs = append(startDirs, filepath.Dir(exe))
		}
		cwd, err := os.Getwd()
		if err == nil {
			startDirs = append(startDirs, cwd)
		}
		startDirs = append(startDirs, ".")

		found := false
		for _, start := range startDirs {
			root := start
			for {
				if info, err := os.Stat(filepath.Join(root, "core", "go.mod")); err == nil && !info.IsDir() {
					projectRoot = root
					found = true
					break
				}
				parent := filepath.Dir(root)
				if parent == root {
					break
				}
				root = parent
			}
			if found {
				break
			}
		}
		if !found {
			projectRoot, _ = os.Getwd()
		}
		ctrlPlaneDB = filepath.Join(projectRoot, "core", "data", "agentctrl.db")
		cliToolsCfgPth = filepath.Join(projectRoot, "core", "data", "cli_tools.json")
	})
}

// ---------------------------------------------------------------------------
// AgentConfig
// ---------------------------------------------------------------------------

// AgentConfig holds the full configuration for a single agent, typically
// loaded from the control-plane database or a registry.json fallback.
type AgentConfig struct {
	ID                    string            `json:"id"`
	Role                  string            `json:"role"`
	Emoji                 string            `json:"emoji"`
	Color                 string            `json:"color"`
	Enabled               bool              `json:"enabled"`
	AgentType             string            `json:"agent_type"`
	Provider              string            `json:"provider"`
	Model                 string            `json:"model"`
	TimeoutSeconds        int               `json:"timeout_seconds"`
	MaxTasksPerCycle      int               `json:"max_tasks_per_cycle"`
	CooldownMinutesOnFail int               `json:"cooldown_minutes_on_failure"`
	Skills                []string          `json:"skills"`
	TaskSource            map[string]any    `json:"task_source"`
	States                map[string]any    `json:"states"`
	Runtime               map[string]any    `json:"runtime"`
	Rooms                 map[string]string `json:"rooms"`
	Instruction           string            `json:"instruction"`
	LinearAPIKey          string            `json:"-"`
	LinearTeamName        string            `json:"-"`
	TelegramBotToken      string            `json:"-"`
	TelegramChatID        string            `json:"-"`
	TargetRepoDir         string            `json:"-"`
	AgentSkipPermissions  bool              `json:"-"`
	StartIntervalSeconds  int               `json:"start_interval_seconds"`
	Launchd               map[string]any    `json:"launchd"`
	CliBinaryPath         string            `json:"cli_binary_path"`
	CliTool               string            `json:"cli_tool"`
	CliAgent              string            `json:"cli_agent"`
	GitConfig             map[string]any    `json:"git_config"`

	// cli_command is stored in JSON but not directly in the struct;
	// use CliCommand() accessor instead.
	cliCommand string
}

// CliCommand returns the agent's CLI command template, falling back to the
// tool's default command from GetCliTools if not set.
func (a *AgentConfig) CliCommand() string {
	if a.cliCommand != "" {
		return a.cliCommand
	}
	// Try cli_command from DB JSON (loaded via custom unmarshal)
	if cmd, ok := a.Runtime["cli_command"].(string); ok && cmd != "" {
		return cmd
	}
	// Fallback: look up the tool's default command
	tools, err := GetCliTools()
	if err == nil {
		for _, t := range tools {
			if t.ID == a.CliTool {
				return t.DefaultCmd
			}
		}
	}
	return ""
}

// --- computed properties (Python @property equivalents) ---

func (a *AgentConfig) LockPath() string {
	raw, _ := a.Runtime["lock"].(string)
	if raw == "" {
		raw = fmt.Sprintf("./%s/.run.lock", a.ID)
	}
	return resolvePath(raw)
}

func (a *AgentConfig) LogPath() string {
	raw, _ := a.Runtime["log"].(string)
	if raw == "" {
		raw = fmt.Sprintf("./%s/supervisor.log", a.ID)
	}
	return resolvePath(raw)
}

// CtrlPlaneDBPath returns the absolute path to the control-plane SQLite database.
func CtrlPlaneDBPath() string {
	ensurePaths()
	return ctrlPlaneDB
}

func (a *AgentConfig) DBPath() string {
	raw, _ := a.Runtime["db"].(string)
	if raw == "" {
		raw = fmt.Sprintf("core/data/agents/%s/state.db", a.ID)
	}
	return resolvePath(raw)
}

func (a *AgentConfig) PlistPath() string {
	raw, _ := a.Runtime["plist"].(string)
	if raw != "" {
		abs := expandPath(raw)
		return abs
	}
	label := a.LaunchdLabel()
	home, _ := os.UserHomeDir()
	switch runtime.GOOS {
	case "darwin":
		return filepath.Join(home, "Library/LaunchAgents", label+".plist")
	case "linux":
		return filepath.Join(home, ".config/systemd/user", label+".service")
	default:
		return filepath.Join(home, ".agentctrl", label+".xml")
	}
}

func (a *AgentConfig) WorkingDir() string {
	raw, _ := a.Runtime["working_dir"].(string)
	if raw == "" {
		raw = "."
	}
	return resolvePath(raw)
}

func (a *AgentConfig) RunnerPath() string {
	raw := normalizeLegacyRelpath(getStringField(a.Runtime, "runner_path"))
	if raw != "" {
		if filepath.IsAbs(raw) {
			return raw
		}
		return filepath.Join(projectRoot, raw)
	}
	ensurePaths()
	// Return path to the compiled runner binary, not source directory
	bin := filepath.Join(projectRoot, "agent-ctrl")
	if _, err := os.Stat(bin); err == nil {
		return bin
	}
	// Fallback: check bin/darwin/agent-runner (Makefile build output)
	alt := filepath.Join(projectRoot, "core", "bin", "darwin", "agent-runner")
	if _, err := os.Stat(alt); err == nil {
		return alt
	}
	return bin
}

// --- launchd helpers ---

func (a *AgentConfig) LaunchdLabelPrefix() string {
	raw := getStringField(a.Launchd, "label_prefix")
	if raw == "" {
		return "com.agentctrl"
	}
	return strings.TrimRight(raw, ".")
}

func (a *AgentConfig) LaunchdLabel() string {
	explicit := getStringField(a.Launchd, "label")
	if explicit != "" {
		return explicit
	}
	return fmt.Sprintf("%s.%s", a.LaunchdLabelPrefix(), a.ID)
}

func (a *AgentConfig) LaunchdMode() string {
	mode := strings.ToLower(getStringField(a.Launchd, "mode"))
	switch mode {
	case "daemon", "service":
		return "daemon"
	case "cron":
		return "cron"
	case "job", "interval":
		return "job"
	}
	if a.StartIntervalSeconds > 0 {
		return "job"
	}
	return "daemon"
}

func (a *AgentConfig) StartInterval() int {
	raw := a.Launchd["start_interval"]
	if raw == nil {
		return a.StartIntervalSeconds
	}
	switch v := raw.(type) {
	case float64:
		return int(v)
	case int:
		return v
	default:
		return 0
	}
}

func (a *AgentConfig) CronExpression() string {
	return getStringField(a.Launchd, "cron_expression")
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

func normalizeLegacyRelpath(raw string) string {
	v := strings.TrimSpace(raw)
	if strings.HasPrefix(v, "agent-ctrl/") {
		return v[len("agent-ctrl/"):]
	}
	return v
}

func expandPath(raw string) string {
	if strings.HasPrefix(raw, "~/") {
		home, _ := os.UserHomeDir()
		if home != "" {
			return filepath.Join(home, raw[2:])
		}
	}
	return raw
}

func resolvePath(raw string) string {
	v := normalizeLegacyRelpath(raw)
	v = expandPath(v)
	if filepath.IsAbs(v) {
		return v
	}
	ensurePaths()
	abs, err := filepath.Abs(filepath.Join(projectRoot, v))
	if err != nil {
		return v
	}
	return abs
}

func getStringField(m map[string]any, key string) string {
	if m == nil {
		return ""
	}
	v, _ := m[key].(string)
	return v
}

func boolVal(v any, fallback bool) bool {
	switch x := v.(type) {
	case bool:
		return x
	case string:
		return x == "1" || strings.EqualFold(x, "true") || strings.EqualFold(x, "yes") || strings.EqualFold(x, "on")
	default:
		return fallback
	}
}

// ---------------------------------------------------------------------------
// Env-file loader (thread-safe)
// ---------------------------------------------------------------------------

var envMu sync.Mutex

func loadEnvFile(path string) {
	envMu.Lock()
	defer envMu.Unlock()

	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()

	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if idx := strings.IndexByte(line, '='); idx > 0 {
			key := strings.TrimSpace(line[:idx])
			val := strings.TrimSpace(line[idx+1:])
			val = strings.Trim(val, `"'`)
			if os.Getenv(key) == "" {
				os.Setenv(key, val)
			}
		}
	}
	if err := sc.Err(); err != nil {
		slog.Warn("env file scan error", "path", path, "error", err)
	}
}

// ---------------------------------------------------------------------------
// Registry loading
// ---------------------------------------------------------------------------

// LoadRegistry reads all agent configs from the control-plane SQLite database.
// Returns an empty slice when the database is not available.
func LoadRegistry(registryPath string) ([]*AgentConfig, error) {
	ensurePaths()
	_ = registryPath // kept for API compatibility, data is now DB-only

	db, err := sql.Open("sqlite", ctrlPlaneDB)
	if err != nil {
		return nil, fmt.Errorf("open control-plane db: %w", err)
	}
	defer db.Close()

	rows, err := db.Query("SELECT config_json FROM agents ORDER BY id")
	if err != nil {
		return nil, fmt.Errorf("query agents: %w", err)
	}
	defer rows.Close()

	var configs []*AgentConfig
	for rows.Next() {
		var configJSON string
		if err := rows.Scan(&configJSON); err != nil {
			slog.Warn("skip invalid agent row", "error", err)
			continue
		}
		var raw json.RawMessage
		if err := json.Unmarshal([]byte(configJSON), &raw); err != nil {
			slog.Warn("skip invalid agent json", "error", err)
			continue
		}
		cfg, err := parseAgentJSON(raw, 0, nil)
		if err != nil {
			slog.Warn("skip invalid agent entry", "error", err)
			continue
		}
		configs = append(configs, cfg)
	}
	return configs, nil
}

// LoadAgentConfig loads a single agent by ID. It is a convenience wrapper
// around LoadRegistry.
func LoadAgentConfig(agentID string, registryPath string) (*AgentConfig, error) {
	configs, err := LoadRegistry(registryPath)
	if err != nil {
		return nil, err
	}
	for _, c := range configs {
		if strings.EqualFold(c.ID, agentID) {
			return c, nil
		}
	}
	var ids []string
	for _, c := range configs {
		ids = append(ids, c.ID)
	}
	return nil, fmt.Errorf("agent %q not found in registry (available: %v)", agentID, ids)
}

// parseAgentJSON unmarshals a single agent entry, applies env-var overrides,
// and returns a populated AgentConfig.
func parseAgentJSON(raw json.RawMessage, idx int, shared map[string]any) (*AgentConfig, error) {
	var a struct {
		ID                    string         `json:"id"`
		Role                  string         `json:"role"`
		Emoji                 string         `json:"emoji"`
		Color                 string         `json:"color"`
		Enabled               *bool          `json:"enabled"`
		AgentType             string         `json:"type"`
		Provider              string         `json:"provider"`
		Model                 string         `json:"model"`
		TimeoutSeconds        *int           `json:"timeout_seconds"`
		MaxTasksPerCycle      *int           `json:"max_tasks_per_cycle"`
		CooldownMinutesOnFail *int           `json:"cooldown_minutes_on_failure"`
		Skills                []string       `json:"skills"`
		TaskSource            map[string]any `json:"task_source"`
		States                map[string]any `json:"states"`
		Runtime               map[string]any `json:"runtime"`
		Rooms                 map[string]any `json:"rooms"`
		Instruction           string         `json:"instruction"`
		StartIntervalSeconds  *int           `json:"start_interval_seconds"`
		Launchd               map[string]any `json:"launchd"`
		CliBinaryPath         string         `json:"cli_binary_path"`
		CliCommand            string         `json:"cli_command"`
		CliTool               string         `json:"cli_tool"`
		CliAgent              string         `json:"cli_agent"`
		GitConfig             map[string]any `json:"git_config"`
	}
	if err := json.Unmarshal(raw, &a); err != nil {
		return nil, err
	}

	agentID := a.ID
	if agentID == "" {
		agentID = fmt.Sprintf("agent-%d", idx)
	}

	// Resolve .env in working directory if present
	workingDir := "."
	if a.Runtime != nil {
		if wd, ok := a.Runtime["working_dir"].(string); ok && wd != "" {
			workingDir = wd
		}
	}
	envPath := filepath.Join(resolvePath(workingDir), ".env")
	if info, err := os.Stat(envPath); err == nil && !info.IsDir() {
		loadEnvFile(envPath)
	}

	rooms := make(map[string]string)
	if a.Rooms != nil {
		for k, v := range a.Rooms {
			if s, ok := v.(string); ok {
				rooms[k] = s
			}
		}
	}

	cfg := &AgentConfig{
		ID:                    agentID,
		Role:                  nonEmpty(a.Role, agentID),
		Emoji:                 nonEmpty(a.Emoji, "🤖"),
		Color:                 nonEmpty(a.Color, "#6366f1"),
		Enabled:               boolPtrVal(a.Enabled, true),
		AgentType:             nonEmpty(a.AgentType, "analyst"),
		Provider:              nonEmpty(a.Provider, "claude"),
		Model:                 nonEmpty(a.Model, "haiku"),
		TimeoutSeconds:        intPtrVal(a.TimeoutSeconds, 900),
		MaxTasksPerCycle:      intPtrVal(a.MaxTasksPerCycle, 1),
		CooldownMinutesOnFail: intPtrVal(a.CooldownMinutesOnFail, 20),
		Skills:                a.Skills,
		TaskSource:            a.TaskSource,
		States:                a.States,
		Runtime:               a.Runtime,
		Rooms:                 rooms,
		Instruction:           a.Instruction,
		LinearAPIKey:          os.Getenv("LINEAR_API_KEY"),
		LinearTeamName:        os.Getenv("LINEAR_TEAM_NAME"),
		TelegramBotToken:      os.Getenv("TELEGRAM_BOT_TOKEN"),
		TelegramChatID:        os.Getenv("TELEGRAM_CHAT_ID"),
		TargetRepoDir:         nonEmpty(os.Getenv("TARGET_REPO_DIR"), "."),
		AgentSkipPermissions:  boolVal(os.Getenv("AGENT_SKIP_PERMISSIONS"), true),
		StartIntervalSeconds:  intPtrVal(a.StartIntervalSeconds, 0),
		Launchd:               a.Launchd,
		CliBinaryPath:         a.CliBinaryPath,
		CliTool:               a.CliTool,
		CliAgent:              a.CliAgent,
		cliCommand:            a.CliCommand,
		GitConfig:             a.GitConfig,
	}

	// Merge shared runtime keys (agent-level wins)
	if cfg.Runtime == nil {
		cfg.Runtime = make(map[string]any)
	}
	for k, v := range shared {
		if _, seen := cfg.Runtime[k]; !seen {
			cfg.Runtime[k] = v
		}
	}

	return cfg, nil
}

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------

func nonEmpty(s, fallback string) string {
	if s == "" {
		return fallback
	}
	return s
}

func boolPtrVal(p *bool, fallback bool) bool {
	if p == nil {
		return fallback
	}
	return *p
}

func intPtrVal(p *int, fallback int) int {
	if p == nil {
		return fallback
	}
	return *p
}

// ---------------------------------------------------------------------------
// GetCliTools
// ---------------------------------------------------------------------------

// CLITool describes a single CLI tool that can be used as a provider.
type CLITool struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	DefaultCmd    string `json:"default_command"`
	ModelsCommand string `json:"models_command,omitempty"`
}

// GetCliTools returns the list of registered CLI tools. If no config file
// exists it writes and returns the default set.
func GetCliTools() ([]CLITool, error) {
	ensurePaths()

	if _, err := os.Stat(cliToolsCfgPth); os.IsNotExist(err) {
		defaults := []CLITool{
			{ID: "codex", Name: "Codex", DefaultCmd: `cat "{prompt_file}" | codex exec {model_arg} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -`, ModelsCommand: "codex debug models"},
			{ID: "claude", Name: "Claude", DefaultCmd: `cat "{prompt_file}" | claude --print {model_arg} --dangerously-skip-permissions`},
			{ID: "gemini", Name: "Gemini", DefaultCmd: `cat "{prompt_file}" | gemini {model_arg}`},
			{ID: "opencode", Name: "OpenCode", DefaultCmd: `cat "{prompt_file}" | opencode run {agent_arg} --pure --dangerously-skip-permissions`, ModelsCommand: "opencode models"},
			{ID: "copilot", Name: "Copilot", DefaultCmd: `cat "{prompt_file}" | copilot {model_arg}`},
		}
		if err := os.MkdirAll(filepath.Dir(cliToolsCfgPth), 0755); err != nil {
			return nil, fmt.Errorf("create data dir: %w", err)
		}
		data, _ := json.MarshalIndent(defaults, "", "  ")
		if err := os.WriteFile(cliToolsCfgPth, data, 0644); err != nil {
			return nil, fmt.Errorf("write cli_tools.json: %w", err)
		}
		return defaults, nil
	}

	data, err := os.ReadFile(cliToolsCfgPth)
	if err != nil {
		return nil, fmt.Errorf("read cli_tools.json: %w", err)
	}
	var tools []CLITool
	if err := json.Unmarshal(data, &tools); err != nil {
		return nil, fmt.Errorf("parse cli_tools.json: %w", err)
	}
	return tools, nil
}
