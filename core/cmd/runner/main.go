package main

import (
	"database/sql"
	"encoding/json"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"time"

	_ "modernc.org/sqlite"

	"github.com/serifcolakel/agent-control/core/internal/config"
	"github.com/serifcolakel/agent-control/core/internal/cron"
	"github.com/serifcolakel/agent-control/core/internal/gitutils"
	"github.com/serifcolakel/agent-control/core/internal/hooks"
	"github.com/serifcolakel/agent-control/core/internal/lockfile"
	"github.com/serifcolakel/agent-control/core/internal/memory"
	"github.com/serifcolakel/agent-control/core/internal/models"
	"github.com/serifcolakel/agent-control/core/internal/notifications"
	"github.com/serifcolakel/agent-control/core/internal/orchestrator"
	"github.com/serifcolakel/agent-control/core/internal/provider"
	"github.com/serifcolakel/agent-control/core/internal/servicemanager"
	"github.com/serifcolakel/agent-control/core/internal/strategies"
	"github.com/serifcolakel/agent-control/core/internal/tracker"
)

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

func main() {
	listAgents := flag.Bool("list", false, "List all registered agents")
	agentID := flag.String("agent", "", "Agent ID")
	discovery := flag.Bool("discovery", false, "Run PO discovery cycle")
	install := flag.Bool("install", false, "Install launchd plist and start agent")
	uninstall := flag.Bool("uninstall", false, "Stop agent and remove plist")
	once := flag.Bool("once", false, "Run one cycle and exit")
	validateProvider := flag.Bool("validate-provider", false, "Run provider smoke validation and exit")
	providerOverride := flag.String("provider", "", "Override provider (cli, claude, noop)")
	cliTool := flag.String("cli-tool", "", "Override CLI tool (codex, claude, gemini, opencode, copilot)")
	registry := flag.String("registry", "", "Path to registry.json")
	logFormat := flag.String("log-format", "plain", "Log format: plain or json")
	_ = logFormat
	flag.Parse()

	if *listAgents {
		listAll(*registry)
		return
	}
	if *agentID == "" {
		flag.Usage()
		os.Exit(1)
	}

	cfg, err := config.LoadAgentConfig(*agentID, *registry)
	if err != nil {
		slog.Error("failed to load agent config", "error", err)
		os.Exit(1)
	}

	if *providerOverride != "" {
		cfg.Provider = *providerOverride
	}

	if *install {
		installAgent(cfg)
		return
	}
	if *uninstall {
		uninstallAgent(cfg)
		return
	}
	if *once {
		runOnce(cfg, *discovery)
		return
	}
	if *validateProvider {
		validateOnce(cfg, *cliTool)
		return
	}
	runLoop(cfg, *discovery)
}

// ---------------------------------------------------------------------------
// install / uninstall
// ---------------------------------------------------------------------------

func installAgent(cfg *config.AgentConfig) {
	content := servicemanager.RenderPlist(cfg)
	servicemanager.WritePlist(cfg.PlistPath(), content)
	servicemanager.Bootstrap(cfg.PlistPath(), cfg.LaunchdLabel())
	slog.Info("installed and bootstrapped", "agent", cfg.ID, "path", cfg.PlistPath())
}

func uninstallAgent(cfg *config.AgentConfig) {
	servicemanager.Bootout(cfg.LaunchdLabel())
	if _, err := os.Stat(cfg.PlistPath()); err == nil {
		os.Remove(cfg.PlistPath())
	}
	slog.Info("uninstalled", "agent", cfg.ID)
}

// ---------------------------------------------------------------------------
// env setup
// ---------------------------------------------------------------------------

const supportedProviders = "cli,claude,noop"
const supportedCliTools = "codex,claude,gemini,opencode,copilot"

func ensureWorkingDirectory(cfg *config.AgentConfig) {
	targetDir := cfg.TargetRepoDir
	if targetDir == "" || targetDir == "." {
		targetDir = cfg.WorkingDir()
	}
	if targetDir == "" || targetDir == "." {
		return
	}
	targetPath := targetDir
	if !filepath.IsAbs(targetPath) {
		cwd, _ := os.Getwd()
		targetPath = filepath.Join(cwd, targetPath)
	}

	// Check if .git already exists
	if _, err := os.Stat(filepath.Join(targetPath, ".git")); err == nil {
		return
	}

	repoURL := ""
	if cfg.GitConfig != nil {
		if r, ok := cfg.GitConfig["repo"].(string); ok {
			repoURL = r
		}
	}

	if repoURL != "" {
		branch := "main"
		if cfg.GitConfig != nil {
			if b, ok := cfg.GitConfig["branch"].(string); ok && b != "" {
				branch = b
			}
		}
		slog.Info("auto-cloning repo", "agent", cfg.ID, "url", repoURL, "branch", branch, "target", targetPath)
		result := gitutils.CloneAndCheckoutRepo(repoURL, branch, targetPath)
		if !result.OK {
			slog.Error("auto-clone failed", "agent", cfg.ID, "error", result.Error)
		} else {
			slog.Info("auto-clone succeeded", "agent", cfg.ID, "path", result.ResolvedPath)
		}
	}

	if _, err := os.Stat(targetPath); err != nil {
		slog.Info("creating target directory", "agent", cfg.ID, "path", targetPath)
		os.MkdirAll(targetPath, 0755)
	}
}

func loadControlPlaneEnv(agentID string) {
	cfgDB := config.CtrlPlaneDBPath()
	if _, err := os.Stat(cfgDB); err != nil {
		return
	}
	db, err := sql.Open("sqlite", cfgDB)
	if err != nil {
		return
	}
	defer db.Close()

	// settings
	rows, err := db.Query("SELECT key, value FROM settings")
	if err == nil {
		for rows.Next() {
			var k, v string
			if rows.Scan(&k, &v) == nil {
				if os.Getenv(k) == "" {
					os.Setenv(k, v)
				}
			}
		}
		rows.Close()
	}

	// secrets
	rows, err = db.Query("SELECT key, value FROM secrets")
	if err == nil {
		for rows.Next() {
			var k, v string
			if rows.Scan(&k, &v) == nil {
				if os.Getenv(k) == "" {
					os.Setenv(k, v)
				}
			}
		}
		rows.Close()
	}

	// agent prompt
	var prompt string
	err = db.QueryRow("SELECT prompt FROM agents WHERE lower(id)=lower(?)", agentID).Scan(&prompt)
	if err == nil && prompt != "" {
		if os.Getenv("AGENT_PROMPT_OVERRIDE") == "" {
			os.Setenv("AGENT_PROMPT_OVERRIDE", prompt)
		}
	}
}

var promptConfigRe = regexp.MustCompile("(?is)```agentctrl-config\\s*(\\{.*?\\})\\s*```")

func extractPromptConfig(rawPrompt string) (string, map[string]any) {
	if rawPrompt == "" {
		return "", nil
	}
	loc := promptConfigRe.FindStringSubmatchIndex(rawPrompt)
	if len(loc) < 4 {
		return rawPrompt, nil
	}
	jsonBlock := rawPrompt[loc[2]:loc[3]]
	var blob map[string]any
	if err := json.Unmarshal([]byte(jsonBlock), &blob); err != nil {
		return rawPrompt, nil
	}
	cleaned := strings.TrimSpace(rawPrompt[:loc[0]] + rawPrompt[loc[1]:])
	return cleaned, blob
}

func deepMerge(dst, src map[string]any) map[string]any {
	out := make(map[string]any, len(dst))
	for k, v := range dst {
		out[k] = v
	}
	for k, v := range src {
		if dv, ok := out[k].(map[string]any); ok {
			if sv, ok := v.(map[string]any); ok {
				out[k] = deepMerge(dv, sv)
				continue
			}
		}
		out[k] = v
	}
	return out
}

func applyPromptRuntimeConfig(cfg *config.AgentConfig) {
	rawPrompt := os.Getenv("AGENT_PROMPT_OVERRIDE")
	cleanedPrompt, promptCfg := extractPromptConfig(rawPrompt)
	if cleanedPrompt != "" {
		os.Setenv("AGENT_PROMPT_OVERRIDE", cleanedPrompt)
		cfg.Instruction = cleanedPrompt
	}
	if promptCfg == nil {
		return
	}

	scalarFields := []string{"provider", "model", "instruction", "target_repo_dir", "linear_api_key", "linear_team_name"}
	intFields := []string{"timeout_seconds", "max_tasks_per_cycle", "cooldown_minutes_on_failure", "start_interval_seconds"}
	boolFields := []string{"enabled", "agent_skip_permissions"}
	dictFields := []string{"task_source", "states", "runtime", "rooms", "launchd"}

	for _, f := range scalarFields {
		if v, ok := promptCfg[f]; ok {
			switch f {
			case "provider":
				cfg.Provider = fmt.Sprint(v)
			case "model":
				cfg.Model = fmt.Sprint(v)
			case "instruction":
				cfg.Instruction = fmt.Sprint(v)
			case "target_repo_dir":
				cfg.TargetRepoDir = fmt.Sprint(v)
			case "linear_api_key":
				cfg.LinearAPIKey = fmt.Sprint(v)
			case "linear_team_name":
				cfg.LinearTeamName = fmt.Sprint(v)
			}
		}
	}
	for _, f := range intFields {
		if v, ok := promptCfg[f].(float64); ok {
			switch f {
			case "timeout_seconds":
				cfg.TimeoutSeconds = int(v)
			case "max_tasks_per_cycle":
				cfg.MaxTasksPerCycle = int(v)
			case "cooldown_minutes_on_failure":
				cfg.CooldownMinutesOnFail = int(v)
			case "start_interval_seconds":
				cfg.StartIntervalSeconds = int(v)
			}
		}
	}
	for _, f := range boolFields {
		if v, ok := promptCfg[f]; ok {
			b := false
			switch x := v.(type) {
			case bool:
				b = x
			case string:
				b = x == "true" || x == "1" || x == "yes"
			}
			switch f {
			case "enabled":
				cfg.Enabled = b
			case "agent_skip_permissions":
				cfg.AgentSkipPermissions = b
			}
		}
	}
	for _, f := range dictFields {
		if v, ok := promptCfg[f].(map[string]any); ok {
			switch f {
			case "task_source":
				cfg.TaskSource = deepMerge(cfg.TaskSource, v)
			case "states":
				cfg.States = deepMerge(cfg.States, v)
			case "runtime":
				cfg.Runtime = deepMerge(cfg.Runtime, v)
			case "rooms":
				if cfg.Rooms == nil {
					cfg.Rooms = make(map[string]string)
				}
				for k, vv := range v {
					cfg.Rooms[k] = fmt.Sprint(vv)
				}
			case "launchd":
				cfg.Launchd = deepMerge(cfg.Launchd, v)
			}
		}
	}
}

func applyRuntimeEnv(cfg *config.AgentConfig) {
	if cfg.Runtime == nil {
		return
	}
	env, _ := cfg.Runtime["env"].(map[string]any)
	for k, v := range env {
		os.Setenv(k, fmt.Sprint(v))
	}
}

func setupAgentEnv(cfg *config.AgentConfig) {
	ensureWorkingDirectory(cfg)

	// .env in working directory
	envPath := filepath.Join(cfg.WorkingDir(), ".env")
	if info, err := os.Stat(envPath); err == nil && !info.IsDir() {
		loadEnvFile(envPath)
	}

	loadControlPlaneEnv(cfg.ID)
	applyPromptRuntimeConfig(cfg)
	applyRuntimeEnv(cfg)

	if os.Getenv("TARGET_REPO_DIR") == "" {
		os.Setenv("TARGET_REPO_DIR", cfg.WorkingDir())
	}
	cfg.LinearAPIKey = getEnv("LINEAR_API_KEY", cfg.LinearAPIKey)
	cfg.LinearTeamName = getEnv("LINEAR_TEAM_NAME", cfg.LinearTeamName)
	cfg.TargetRepoDir = getEnv("TARGET_REPO_DIR", cfg.TargetRepoDir)
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func loadEnvFile(path string) {
	data, err := os.ReadFile(path)
	if err != nil {
		return
	}
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") || !strings.Contains(line, "=") {
			continue
		}
		parts := strings.SplitN(line, "=", 2)
		if len(parts) == 2 {
			k := strings.TrimSpace(parts[0])
			v := strings.Trim(strings.TrimSpace(parts[1]), `"'`)
			if os.Getenv(k) == "" {
				os.Setenv(k, v)
			}
		}
	}
}

// ---------------------------------------------------------------------------
// pre-flight check
// ---------------------------------------------------------------------------

func executePreflightCheck(cfg *config.AgentConfig, mem *memory.MemoryStore) bool {
	if cfg.Provider != "cli" && cfg.Provider != "claude" {
		return true
	}
	slog.Info("running pre-flight check", "agent", cfg.ID, "provider", cfg.Provider)
	prov := buildProvider(cfg)
	result := prov.PreflightCheck()
	if result.Status == "completed" {
		return true
	}

	msg := result.Summary
	if msg == "" {
		msg = fmt.Sprintf("Pre-flight check failed for provider %s", cfg.Provider)
	}
	slog.Error(msg, "agent", cfg.ID)
	if mem != nil {
		mem.RecordEvent(cfg.ID, "task_blocked", "PREFLIGHT", "CLI check failed: "+msg, nil)
	}
	notifications.SendTelegramMessage(
		fmt.Sprintf("⚠️ *%s BLOCKED*\n\nPre-flight check failed: %s", cfg.ID, msg),
		"", "",
	)
	return false
}

// ---------------------------------------------------------------------------
// component factory (reduces duplication)
// ---------------------------------------------------------------------------

type runnerComponents struct {
	lock  *lockfile.LockFile
	mem   *memory.MemoryStore
	orch  *orchestrator.Orchestrator
	hookR *hooks.HookRunner
}

func buildComponents(cfg *config.AgentConfig) *runnerComponents {
	lock := lockfile.NewLockFile(cfg.LockPath())
	if !lock.Acquire() {
		slog.Info("another cycle is active, skipping", "agent", cfg.ID)
		return &runnerComponents{lock: lock}
	}

	os.MkdirAll(filepath.Dir(cfg.DBPath()), 0755)
	mem, err := memory.NewMemoryStore(cfg.DBPath())
	if err != nil {
		slog.Error("failed to open memory db", "error", err)
		lock.Release()
		return nil
	}

	trk := buildTracker(cfg)
	prov := buildProvider(cfg)

	agentConfig := map[string]any{
		"id":          cfg.ID,
		"role":        cfg.Role,
		"instruction": cfg.Instruction,
		"provider":    cfg.Provider,
		"model":       cfg.Model,
		"skills":      cfg.Skills,
		"runtime":     cfg.Runtime,
	}

	hooksDB := config.CtrlPlaneDBPath()
	hookR, _ := hooks.NewHookRunner(hooksDB, cfg.ID, cfg.TargetRepoDir, nil)

	orch := orchestrator.NewOrchestrator(
		cfg.ID, agentConfig,
		trk, prov, mem,
		cfg.MaxTasksPerCycle, cfg.CooldownMinutesOnFail, cfg.TargetRepoDir,
		orchestrator.WithHookRunner(hookR),
	)

	return &runnerComponents{lock: lock, mem: mem, orch: orch, hookR: hookR}
}

func (rc *runnerComponents) close() {
	if rc.hookR != nil {
		rc.hookR.Close()
	}
	if rc.mem != nil {
		rc.mem.Close()
	}
	if rc.lock != nil {
		rc.lock.Release()
	}
}

// ---------------------------------------------------------------------------
// run modes
// ---------------------------------------------------------------------------

func runOnce(cfg *config.AgentConfig, discovery bool) {
	setupAgentEnv(cfg)
	comps := buildComponents(cfg)
	if comps == nil || comps.orch == nil {
		return
	}
	defer comps.close()

	if !discovery && !comps.orch.CheckCycleGate() {
		slog.Info("pre-hook blocked, exiting", "agent", cfg.ID)
		return
	}
	if !discovery && !executePreflightCheck(cfg, comps.mem) {
		return
	}
	if discovery {
		comps.orch.RunDiscovery()
	} else {
		comps.orch.RunCycle()
	}
}

func runLoop(cfg *config.AgentConfig, discovery bool) {
	// Signal handling with graceful shutdown coordination
	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGTERM, syscall.SIGINT)

	for {
		// On discovery mode, just run once
		if discovery {
			runOnce(cfg, true)
			return
		}

		setupAgentEnv(cfg)
		comps := buildComponents(cfg)
		if comps == nil || comps.orch == nil {
			select {
			case <-sigCh:
				return
			case <-time.After(60 * time.Second):
				continue
			}
		}

		// Check pre-hooks first — if hook blocks, skip pre-flight and retry later
		if !comps.orch.CheckCycleGate() {
			slog.Info("pre-hook blocked, sleeping", "agent", cfg.ID)
			comps.close()
			time.Sleep(60 * time.Second)
			continue
		}

		// Pre-flight retry loop
		for !executePreflightCheck(cfg, comps.mem) {
			slog.Warn("pre-flight check failed, retrying in 60min", "agent", cfg.ID)
			comps.close()
			time.Sleep(3600 * time.Second)
			setupAgentEnv(cfg)
			comps = buildComponents(cfg)
			if comps == nil || comps.orch == nil {
				break
			}
			if !comps.orch.CheckCycleGate() {
				slog.Info("pre-hook blocked during pre-flight retry", "agent", cfg.ID)
				comps.close()
				time.Sleep(60 * time.Second)
				break
			}
		}
		if comps == nil || comps.orch == nil {
			return
		}

		// Main loop
	loop:
		for {
			select {
			case <-sigCh:
				comps.close()
				slog.Info("shutdown complete", "agent", cfg.ID)
				return
			default:
			}

			func() {
				defer func() {
					if r := recover(); r != nil {
						errMsg := fmt.Sprintf("panic: %v", r)
						slog.Error("run loop panic", "agent", cfg.ID, "error", errMsg)
						notifications.SendTelegramMessage(
							fmt.Sprintf("🚨 *%s Panic*\n\n`%s`", cfg.Role, errMsg),
							"", "",
						)
					}
				}()
				comps.orch.RunCycle()
			}()

			// Cron scheduling
			mode := cfg.LaunchdMode()
			if mode == "cron" && cfg.CronExpression() != "" {
				next := cron.NextRun(cfg.CronExpression(), time.Now())
				if next != nil {
					sleepSecs := int(time.Until(*next).Seconds())
					if sleepSecs < 1 {
						sleepSecs = 1
					}
					slog.Info("cron: next run", "agent", cfg.ID, "at", next.Format(time.RFC3339), "sleep", sleepSecs)
					comps.close()
					select {
					case <-sigCh:
						return
					case <-time.After(time.Duration(sleepSecs) * time.Second):
					}
					break loop
				}
				comps.close()
				time.Sleep(3600 * time.Second)
				break loop
			}

			sleepDuration := cfg.StartIntervalSeconds
			if sleepDuration <= 0 {
				sleepDuration = 60
			}
			comps.close()
			select {
			case <-sigCh:
				return
			case <-time.After(time.Duration(sleepDuration) * time.Second):
			}
			break loop
		}
	}
}

func validateOnce(cfg *config.AgentConfig, cliTool string) {
	setupAgentEnv(cfg)

	// Set CI env vars
	os.Setenv("CI", "1")
	os.Setenv("GIT_TERMINAL_PROMPT", "0")
	os.Setenv("GH_PROMPT_DISABLED", "1")

	if cliTool != "" {
		defaultCmd := defaultCliCommand(cliTool, cfg.Model, cfg.CliBinaryPath)
		os.Setenv("AGENT_CLI_TOOL", cliTool)
		os.Setenv("AGENT_CLI_COMMAND", defaultCmd)
	}

	prompter := strategies.GetStrategy()
	task := models.Task{
		ID: "provider-validation", Identifier: "PROVIDER-VALIDATION",
		Title:       "Provider validation (" + cfg.Provider + ")",
		Description: prompter.ValidationDescription(map[string]any{"runtime": cfg.Runtime}, cfg.Provider),
		Priority:    1, StateName: "Validation",
	}
	ctx := models.MemoryContext{TaskID: task.ID}
	prov := buildProvider(cfg)

	prompt := prompter.ValidationPrompt(map[string]any{"runtime": cfg.Runtime})
	if prompt == "" {
		prompt = prompter.BuildPrompt(task, ctx, map[string]any{
			"instruction": cfg.Instruction,
			"runtime":     cfg.Runtime,
			"skills":      cfg.Skills,
		})
	}
	result := prov.Run(task, ctx, prompt)

	out, _ := json.MarshalIndent(map[string]any{
		"agent":      cfg.ID,
		"provider":   cfg.Provider,
		"cli_tool":   os.Getenv("AGENT_CLI_TOOL"),
		"status":     result.Status,
		"summary":    result.Summary,
		"payload":    result.Payload,
		"raw_output": result.RawOutput,
		"run_meta":   result.RunMeta,
	}, "", "  ")
	fmt.Println(string(out))

	if result.Status == "completed" {
		os.Exit(0)
	}
	os.Exit(2)
}

func defaultCliCommand(cliTool, model, cliBinaryPath string) string {
	tools, err := config.GetCliTools()
	if err != nil {
		return fmt.Sprintf(`cat "{prompt_file}" | %s exec {model_arg} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -`, cliTool)
	}
	for _, t := range tools {
		if t.ID == cliTool && t.DefaultCmd != "" {
			return t.DefaultCmd
		}
	}
	return fmt.Sprintf(`cat "{prompt_file}" | %s exec {model_arg} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -`, cliTool)
}

func listAll(registryPath string) {
	configs, err := config.LoadRegistry(registryPath)
	if err != nil {
		slog.Error("failed to load registry", "error", err)
		return
	}
	fmt.Printf("\n%-12s %-18s %-12s %-10s %s\n", "ID", "Role", "Type", "Provider", "Enabled")
	fmt.Println(strings.Repeat("-", 60))
	for _, c := range configs {
		status := "✓"
		if !c.Enabled {
			status = "✗"
		}
		fmt.Printf("%-12s %-18s %-12s %-10s %s\n", c.ID, c.Role, c.AgentType, c.Provider, status)
	}
	fmt.Println()
}

// ---------------------------------------------------------------------------
// factories
// ---------------------------------------------------------------------------

func buildTracker(cfg *config.AgentConfig) tracker.TrackerAdapter {
	source := "local"
	if cfg.TaskSource != nil {
		if t, ok := cfg.TaskSource["type"].(string); ok && t != "" {
			source = t
		}
	}
	source = strings.ToLower(strings.TrimSpace(source))

	switch source {
	case "none":
		return &tracker.NoopTrackerAdapter{}
	case "github":
		repo, _ := cfg.TaskSource["repo"].(string)
		if repo == "" {
			slog.Warn("GitHub task source requires repo in task_source config")
			return &tracker.NoopTrackerAdapter{}
		}
		token, _ := cfg.TaskSource["token"].(string)
		if token == "" {
			token = os.Getenv("GITHUB_TOKEN")
		}
		return tracker.NewGitHubTrackerAdapter(repo, token, cfg.States)
	default:
		tasksDir, _ := cfg.TaskSource["path"].(string)
		if tasksDir == "" {
			tasksDir = fmt.Sprintf("data/agents/%s/tasks", cfg.ID)
		}
		return tracker.NewLocalTrackerAdapter(tasksDir, cfg.States)
	}
}

func buildProvider(cfg *config.AgentConfig) provider.ProviderAdapter {
	switch cfg.Provider {
	case "claude":
		model := cfg.Model
		if model == "" {
			model = os.Getenv("PROVIDER_MODEL")
		}
		if model == "" {
			model = os.Getenv("AGENT_MODEL")
		}
		if model == "" {
			model = "haiku"
		}
		adapter := provider.NewClaudeProviderAdapter(model, cfg.TimeoutSeconds, cfg.TargetRepoDir)
		_ = adapter
		return adapter
	case "cli":
		cmdTmpl := os.Getenv("AGENT_CLI_COMMAND")
		if cmdTmpl == "" {
			cmdTmpl = cfg.CliCommand()
		}
		return provider.NewCliProviderAdapter(cmdTmpl, cfg.TimeoutSeconds, cfg.TargetRepoDir)
	default:
		return &provider.NoopProviderAdapter{}
	}
}
