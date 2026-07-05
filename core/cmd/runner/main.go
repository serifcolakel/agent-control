package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/serifcolakel/agent-control/core/internal/config"
	"github.com/serifcolakel/agent-control/core/internal/hooks"
	"github.com/serifcolakel/agent-control/core/internal/lockfile"
	"github.com/serifcolakel/agent-control/core/internal/memory"
	"github.com/serifcolakel/agent-control/core/internal/models"
	"github.com/serifcolakel/agent-control/core/internal/orchestrator"
	"github.com/serifcolakel/agent-control/core/internal/provider"
	"github.com/serifcolakel/agent-control/core/internal/strategies"
	"github.com/serifcolakel/agent-control/core/internal/tracker"
)

func main() {
	listAgents := flag.Bool("list", false, "List all registered agents")
	agentID := flag.String("agent", "", "Agent ID")
	discovery := flag.Bool("discovery", false, "Run discovery cycle")
	install := flag.Bool("install", false, "Install service")
	uninstall := flag.Bool("uninstall", false, "Uninstall service")
	once := flag.Bool("once", false, "Run one cycle and exit")
	validateProvider := flag.Bool("validate-provider", false, "Run provider smoke validation")
	providerOverride := flag.String("provider", "", "Override provider")
	cliTool := flag.String("cli-tool", "", "Override CLI tool")
	registry := flag.String("registry", "", "Path to registry.json")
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

	// Merge env overrides
	if *providerOverride != "" {
		cfg.Provider = *providerOverride
	}

	// Signal handler
	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGTERM, syscall.SIGINT)

	go func() {
		<-sigCh
		slog.Info("signal received, shutting down")
		os.Exit(0)
	}()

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

func installAgent(cfg *config.AgentConfig) {
	// TODO: use servicemanager when available
	slog.Info("install not implemented in Go runner yet")
}

func uninstallAgent(cfg *config.AgentConfig) {
	slog.Info("uninstall not implemented in Go runner yet")
}

func runOnce(cfg *config.AgentConfig, discovery bool) {
	lock := lockfile.NewLockFile(cfg.LockPath())
	if !lock.Acquire() {
		slog.Info("another cycle is active, skipping", "agent", cfg.ID)
		return
	}
	defer lock.Release()

	mem, err := memory.NewMemoryStore(cfg.DBPath())
	if err != nil {
		slog.Error("failed to open memory db", "error", err)
		return
	}
	defer mem.Close()

	trk := buildTracker(cfg)
	prov := buildProvider(cfg)
	hookR, _ := hooks.NewHookRunner(
		filepath.Join("engine", "data", "agentctrl.db"),
		cfg.ID, cfg.WorkingDir(), nil)
	if hookR != nil {
		defer hookR.Close()
	}

	orch := orchestrator.NewOrchestrator(
		cfg.ID, map[string]any{
			"id":          cfg.ID,
			"role":        cfg.Role,
			"instruction": cfg.Instruction,
			"provider":    cfg.Provider,
			"model":       cfg.Model,
			"skills":      cfg.Skills,
			"runtime":     cfg.Runtime,
		},
		trk, prov, mem,
		cfg.MaxTasksPerCycle, cfg.CooldownMinutesOnFail, cfg.TargetRepoDir,
		orchestrator.WithHookRunner(hookR),
	)

	if !orch.CheckCycleGate() {
		return
	}

	if discovery {
		orch.RunDiscovery()
	} else {
		orch.RunCycle()
	}
}

func runLoop(cfg *config.AgentConfig, discovery bool) {
	for {
		lock := lockfile.NewLockFile(cfg.LockPath())
		if !lock.Acquire() {
			slog.Info("another cycle is active, sleeping", "agent", cfg.ID)
			time.Sleep(60 * time.Second)
			continue
		}

		mem, err := memory.NewMemoryStore(cfg.DBPath())
		if err != nil {
			lock.Release()
			slog.Error("failed to open memory db", "error", err)
			time.Sleep(60 * time.Second)
			continue
		}

		trk := buildTracker(cfg)
		prov := buildProvider(cfg)
		hookR, _ := hooks.NewHookRunner(
			filepath.Join("engine", "data", "agentctrl.db"),
			cfg.ID, cfg.WorkingDir(), nil)

		orch := orchestrator.NewOrchestrator(
			cfg.ID, map[string]any{
				"id":          cfg.ID,
				"role":        cfg.Role,
				"instruction": cfg.Instruction,
				"provider":    cfg.Provider,
				"model":       cfg.Model,
				"skills":      cfg.Skills,
				"runtime":     cfg.Runtime,
			},
			trk, prov, mem,
			cfg.MaxTasksPerCycle, cfg.CooldownMinutesOnFail, cfg.TargetRepoDir,
			orchestrator.WithHookRunner(hookR),
		)

		if discovery {
			orch.RunDiscovery()
			mem.Close()
			lock.Release()
			return
		}

		if !orch.CheckCycleGate() {
			mem.Close()
			lock.Release()
			time.Sleep(60 * time.Second)
			continue
		}

		orch.RunCycle()
		mem.Close()
		lock.Release()

		sleepDuration := cfg.StartIntervalSeconds
		if sleepDuration <= 0 {
			sleepDuration = 60
		}
		time.Sleep(time.Duration(sleepDuration) * time.Second)
	}
}

func validateOnce(cfg *config.AgentConfig, cliTool string) {
	prompter := strategies.GetStrategy()
	task := models.Task{
		ID: "provider-validation", Identifier: "PROVIDER-VALIDATION",
		Title: "Provider validation (" + cfg.Provider + ")",
		Description: prompter.ValidationDescription(
			map[string]any{"runtime": cfg.Runtime},
			cfg.Provider,
		),
		Priority: 1, StateName: "Validation",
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
		"cli_tool":   cliTool,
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
	default: // local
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
		return provider.NewClaudeProviderAdapter(model, cfg.TimeoutSeconds, cfg.TargetRepoDir)
	case "cli":
		cmdTmpl := os.Getenv("AGENT_CLI_COMMAND")
		return provider.NewCliProviderAdapter(cmdTmpl, cfg.TimeoutSeconds, cfg.TargetRepoDir)
	default:
		return &provider.NoopProviderAdapter{}
	}
}
