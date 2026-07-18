package agentmanager

import (
	"database/sql"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	_ "modernc.org/sqlite"

	"github.com/serifcolakel/agent-control/core/internal/config"
	"github.com/serifcolakel/agent-control/core/internal/office"
	"github.com/serifcolakel/agent-control/core/internal/servicemanager"
	"github.com/serifcolakel/agent-control/core/internal/sysinfo"
)

// AgentManager manages agent lifecycle (start/stop/restart/install/uninstall).
type AgentManager struct {
	configPath      string
	projectRoot     string
	mu              sync.Mutex
	agents          []office.DashboardAgent
	activeProcesses map[string]*exec.Cmd
}

func NewAgentManager(configPath, projectRoot string) *AgentManager {
	m := &AgentManager{
		configPath:      configPath,
		projectRoot:     projectRoot,
		activeProcesses: make(map[string]*exec.Cmd),
	}
	m.ReloadConfig()
	return m
}

func (m *AgentManager) ReloadConfig() {
	sysinfo.InvalidateServicesCache()
	m.mu.Lock()
	defer m.mu.Unlock()
	m.agents = office.DashboardAgents(m.configPath)
}

func (m *AgentManager) labelRunningMap() map[string]bool {
	running := map[string]bool{}
	for _, s := range sysinfo.GetManagedServices("agentctrl") {
		name, _ := s["name"].(string)
		pid, _ := s["pid"].(string)
		running[name] = pid != "" && pid != "-"
	}

	m.mu.Lock()
	defer m.mu.Unlock()
	for label, cmd := range m.activeProcesses {
		if cmd != nil && cmd.Process != nil {
			running[label] = true
		}
	}
	return running
}

func resolveExistingPath(candidates []string) string {
	for _, c := range candidates {
		if c == "" {
			continue
		}
		if _, err := os.Stat(c); err == nil {
			return c
		}
	}
	return ""
}

func clearAgentRuntimeDir(agentID, projectRoot string) (map[string]any, error) {
	if strings.TrimSpace(agentID) == "" {
		return nil, fmt.Errorf("agent_id is required")
	}
	runtimeDir := filepath.Join(projectRoot, "core", "data", "agents", agentID)
	if err := os.MkdirAll(runtimeDir, 0755); err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(runtimeDir)
	if err != nil {
		return nil, err
	}
	removed := 0
	for _, e := range entries {
		p := filepath.Join(runtimeDir, e.Name())
		if e.IsDir() {
			os.RemoveAll(p)
		} else {
			os.Remove(p)
		}
		removed++
	}
	return map[string]any{"ok": true, "removed": removed, "path": runtimeDir}, nil
}

// GetAllStates returns the computed states for all registered agents.
func (m *AgentManager) GetAllStates() []map[string]any {
	runningLabels := m.labelRunningMap()

	m.mu.Lock()
	snapshot := make([]office.DashboardAgent, len(m.agents))
	copy(snapshot, m.agents)
	m.mu.Unlock()

	var results []map[string]any
	for _, a := range snapshot {
		lockPath := resolveExistingPath([]string{
			a.LockPath,
			filepath.Join(m.projectRoot, "data/agents", a.ID, ".run.lock"),
		})
		dbPath := resolveExistingPath([]string{
			a.DBPath,
			filepath.Join(m.projectRoot, "data/agents", a.ID, "state.db"),
		})
		logPath := resolveExistingPath([]string{
			a.LogPath,
			filepath.Join(m.projectRoot, "data/agents", a.ID, a.ID+".log"),
		})

		serviceActive := runningLabels[a.Label]
		isActive := (lockPath != "" && fileExists(lockPath)) || serviceActive

		rooms := map[string]string{}
		for k, v := range a.Rooms {
			if s, ok := v.(string); ok {
				rooms[k] = s
			}
		}

		state := office.ParseDBState(dbPath, a.ID, isActive, rooms)

		// Fallback to log parsing
		if strings.ToLower(state.Status) == "standby" {
			content := ""
			if logPath != "" {
				if data, err := os.ReadFile(logPath); err == nil {
					content = string(data)
				}
			}
			state = office.ParseLog(content, isActive, rooms)
		} else if logPath != "" {
			if data, err := os.ReadFile(logPath); err == nil {
				lines := strings.Split(string(data), "\n")
				var tailLines []string
				for _, line := range lines {
					if trimmed := strings.TrimSpace(line); trimmed != "" {
						tailLines = append(tailLines, trimmed)
					}
				}
				if len(tailLines) > 20 {
					tailLines = tailLines[len(tailLines)-20:]
				}
				existingLogs := state.Logs
				state.Logs = append(tailLines, existingLogs...)
				if len(state.Logs) > 40 {
					state.Logs = state.Logs[:40]
				}
			}
		}

		runtimeInfo := a.Runtime
		result := map[string]any{
			"id":      a.ID,
			"role":    a.Role,
			"emoji":   a.Emoji,
			"color":   a.Color,
			"active":  isActive,
			"runtime": runtimeInfo,
			"status":  state.Status,
			"room":    state.Room,
			"task":    state.Task,
			"task_id": state.TaskID,
			"history": state.History,
			"logs":    state.Logs,
		}
		results = append(results, result)
	}
	return results
}

func fileExists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

// GetAgentDBPath finds the state.db path for a specific agent.
func (m *AgentManager) GetAgentDBPath(agentID string) string {
	m.mu.Lock()
	snapshot := make([]office.DashboardAgent, len(m.agents))
	copy(snapshot, m.agents)
	m.mu.Unlock()
	for _, a := range snapshot {
		if a.ID == agentID {
			return resolveExistingPath([]string{
				a.DBPath,
				filepath.Join(m.projectRoot, "core", "data", "agents", agentID, "state.db"),
			})
		}
	}
	return ""
}

func (m *AgentManager) GetAgentLogPath(agentID string) string {
	m.mu.Lock()
	snapshot := make([]office.DashboardAgent, len(m.agents))
	copy(snapshot, m.agents)
	m.mu.Unlock()
	for _, a := range snapshot {
		if a.ID == agentID {
			return resolveExistingPath([]string{
				a.LogPath,
				filepath.Join(m.projectRoot, "data/agents", agentID, agentID+".log"),
			})
		}
	}
	return filepath.Join(m.projectRoot, "data/agents", agentID, agentID+".log")
}

// GetRuntimeInspector returns detailed runtime info for all agents.
func (m *AgentManager) GetRuntimeInspector() map[string]any {
	m.mu.Lock()
	snapshot := make([]office.DashboardAgent, len(m.agents))
	copy(snapshot, m.agents)
	m.mu.Unlock()

	var items []map[string]any
	for _, a := range snapshot {
		item := map[string]any{
			"id":        a.ID,
			"db_path":   a.DBPath,
			"lock_path": a.LockPath,
			"db": map[string]any{
				"exists":      false,
				"tables":      map[string]any{},
				"last_events": []any{},
			},
			"lock": map[string]any{
				"exists": false,
			},
		}

		if a.DBPath != "" {
			if db, err := sql.Open("sqlite", a.DBPath); err == nil {
				item["db"].(map[string]any)["exists"] = true
				tables := map[string]any{}
				for _, t := range []string{"runs", "handoffs", "cooldowns", "agent_events", "kv_store"} {
					var count int
					db.QueryRow(fmt.Sprintf("SELECT COUNT(*) FROM %s", t)).Scan(&count)
					tables[t] = count
				}
				item["db"].(map[string]any)["tables"] = tables

				rows, _ := db.Query(`
					SELECT event_type, task_identifier, task_title, created_at
					FROM agent_events ORDER BY id DESC LIMIT 8`)
				if rows != nil {
					var events []map[string]any
					for rows.Next() {
						var etype, tident, ttitle, createdAt string
						if rows.Scan(&etype, &tident, &ttitle, &createdAt) == nil {
							events = append(events, map[string]any{
								"event_type":      etype,
								"task_identifier": tident,
								"task_title":      ttitle,
								"created_at":      createdAt,
							})
						}
					}
					rows.Close()
					item["db"].(map[string]any)["last_events"] = events
				}
				db.Close()
			}
		}

		if a.LockPath != "" {
			if data, err := os.ReadFile(a.LockPath); err == nil {
				item["lock"].(map[string]any)["exists"] = true
				content := string(data)
				if len(content) > 2000 {
					content = content[:2000]
				}
				item["lock"].(map[string]any)["content"] = content
			}
		}
		items = append(items, item)
	}
	return map[string]any{"items": items}
}

// PerformAction executes an action on an agent.
func (m *AgentManager) PerformAction(agentID, action string, payload map[string]any) map[string]any {
	m.mu.Lock()
	var agent *office.DashboardAgent
	for i := range m.agents {
		if m.agents[i].ID == agentID {
			agent = &m.agents[i]
			break
		}
	}
	m.mu.Unlock()

	if agent == nil {
		return map[string]any{"error": "NotFound"}
	}
	sysinfo.InvalidateServicesCache()

	slog.Info("AgentManager action", "action", action, "agent", agentID)

	switch action {
	case "stop":
		return m.actionStop(agent)
	case "start":
		return m.actionStart(agent)
	case "restart":
		return m.actionRestart(agent)
	case "install":
		return m.actionInstall(agent)
	case "uninstall":
		return m.actionUninstall(agent)
	case "run_once":
		return m.actionRunOnce(agent)
	case "clear_cooldown":
		return m.actionClearCooldown(agent, payload)
	case "clear_agent_runtime":
		return m.actionClearRuntime(agent)
	default:
		return map[string]any{"error": "Invalid"}
	}
}

func useBuiltinRunner(cfg *config.AgentConfig) bool {
	if os.Getenv("AGENT_USE_BUILTIN_RUNNER") == "true" || os.Getenv("DAEMONLESS_MODE") == "true" {
		return true
	}
	if _, err := os.Stat("/.dockerenv"); err == nil {
		return true
	}
	if runtime.GOOS == "linux" {
		cmd := exec.Command("systemctl", "--user", "status")
		if err := cmd.Run(); err != nil {
			return true
		}
	} else if runtime.GOOS == "darwin" {
		cmd := exec.Command("launchctl", "print", "gui")
		if err := cmd.Run(); err != nil {
			return true
		}
	} else if runtime.GOOS != "windows" {
		return true
	}
	return false
}

func (m *AgentManager) actionStop(a *office.DashboardAgent) map[string]any {
	m.mu.Lock()
	cmd, isBuiltin := m.activeProcesses[a.Label]
	if isBuiltin {
		delete(m.activeProcesses, a.Label)
	}
	m.mu.Unlock()

	if isBuiltin && cmd != nil {
		terminateProcessGroup(cmd)
	}

	cfg, err := config.LoadAgentConfig(a.ID, m.configPath)
	if err == nil {
		servicemanager.Bootout(cfg.LaunchdLabel())
	}
	if a.LockPath != "" {
		os.Remove(a.LockPath)
	}
	return map[string]any{"ok": true}
}

func (m *AgentManager) actionStart(a *office.DashboardAgent) map[string]any {
	if a.LockPath != "" {
		os.Remove(a.LockPath)
	}

	cfg, err := config.LoadAgentConfig(a.ID, m.configPath)
	if err != nil {
		return map[string]any{"error": err.Error()}
	}

	if useBuiltinRunner(cfg) {
		runnerPath := cfg.RunnerPath()
		cmd := exec.Command(runnerPath, "--agent", cfg.ID)
		cmd.Dir = m.projectRoot

		logPath := cfg.LogPath()
		os.MkdirAll(filepath.Dir(logPath), 0755)
		logFile, err := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0644)
		if err != nil {
			slog.Error("failed to open log file for background agent", "agent", cfg.ID, "path", logPath, "error", err)
			return map[string]any{"error": err.Error()}
		}
		cmd.Stdout = logFile
		cmd.Stderr = logFile

		if err := cmd.Start(); err != nil {
			logFile.Close()
			slog.Error("failed to start built-in background runner", "agent", cfg.ID, "error", err)
			return map[string]any{"error": err.Error()}
		}

		m.mu.Lock()
		if m.activeProcesses == nil {
			m.activeProcesses = make(map[string]*exec.Cmd)
		}
		m.activeProcesses[a.Label] = cmd
		m.mu.Unlock()

		go func(label string, c *exec.Cmd, f *os.File) {
			defer f.Close()
			c.Wait()
			m.mu.Lock()
			if m.activeProcesses[label] == c {
				delete(m.activeProcesses, label)
			}
			m.mu.Unlock()
		}(a.Label, cmd, logFile)

		return map[string]any{"ok": true}
	}

	if a.PlistPath != "" {
		content := servicemanager.RenderPlist(cfg)
		servicemanager.WritePlist(cfg.PlistPath(), content)
		servicemanager.Bootstrap(cfg.PlistPath(), cfg.LaunchdLabel())
	} else if len(a.Command) > 0 {
		cmd := exec.Command(a.Command[0], a.Command[1:]...)
		cmd.Run()
	}
	return map[string]any{"ok": true}
}

func (m *AgentManager) actionRestart(a *office.DashboardAgent) map[string]any {
	m.actionStop(a)
	time.Sleep(300 * time.Millisecond)
	return m.actionStart(a)
}

func (m *AgentManager) actionInstall(a *office.DashboardAgent) map[string]any {
	cfg, err := config.LoadAgentConfig(a.ID, m.configPath)
	if err != nil {
		return map[string]any{"error": err.Error()}
	}
	content := servicemanager.RenderPlist(cfg)
	servicemanager.WritePlist(cfg.PlistPath(), content)
	servicemanager.Bootstrap(cfg.PlistPath(), cfg.LaunchdLabel())
	return map[string]any{"ok": true}
}

func (m *AgentManager) actionUninstall(a *office.DashboardAgent) map[string]any {
	cfg, err := config.LoadAgentConfig(a.ID, m.configPath)
	if err == nil {
		servicemanager.Bootout(cfg.LaunchdLabel())
	}
	if a.PlistPath != "" {
		os.Remove(a.PlistPath)
		if runtime.GOOS == "linux" {
			timerPath := strings.Replace(a.PlistPath, ".service", ".timer", 1)
			os.Remove(timerPath)
		}
	}
	if a.LockPath != "" {
		os.Remove(a.LockPath)
	}
	return map[string]any{"ok": true}
}

func (m *AgentManager) actionRunOnce(a *office.DashboardAgent) map[string]any {
	cfg, err := config.LoadAgentConfig(a.ID, m.configPath)
	if err != nil {
		return map[string]any{"error": err.Error()}
	}
	runnerPath := cfg.RunnerPath()
	cmd := exec.Command(runnerPath, "--agent", cfg.ID, "--once")
	cmd.Dir = m.projectRoot
	cmd.Stdout = nil
	cmd.Stderr = nil
	if err := cmd.Start(); err == nil {
		done := make(chan error, 1)
		go func() { done <- cmd.Wait() }()
		select {
		case <-time.After(300 * time.Second):
			terminateProcessGroup(cmd)
		case <-done:
		}
	}
	return map[string]any{"ok": true}
}

func (m *AgentManager) actionClearCooldown(a *office.DashboardAgent, payload map[string]any) map[string]any {
	cfg, err := config.LoadAgentConfig(a.ID, m.configPath)
	if err != nil {
		return map[string]any{"error": err.Error()}
	}
	dbPath := cfg.DBPath()
	if dbPath == "" {
		return map[string]any{"ok": true}
	}
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return map[string]any{"error": err.Error()}
	}
	defer db.Close()

	taskID, _ := payload["task_id"].(string)
	if taskID != "" {
		db.Exec("DELETE FROM cooldowns WHERE task_id = ?", taskID)
	} else {
		db.Exec("DELETE FROM cooldowns")
	}
	return map[string]any{"ok": true, "task_id": taskID}
}

func (m *AgentManager) actionClearRuntime(a *office.DashboardAgent) map[string]any {
	cfg, err := config.LoadAgentConfig(a.ID, m.configPath)
	if err == nil {
		servicemanager.Bootout(cfg.LaunchdLabel())
	}
	if a.LockPath != "" {
		os.Remove(a.LockPath)
	}
	result, _ := clearAgentRuntimeDir(a.ID, m.projectRoot)
	return result
}
