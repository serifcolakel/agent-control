package main

import (
	"bufio"
	"bytes"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "modernc.org/sqlite"

	"github.com/serifcolakel/agent-control/core/internal/agentmanager"
	"github.com/serifcolakel/agent-control/core/internal/cliagents"
	"github.com/serifcolakel/agent-control/core/internal/config"
	"github.com/serifcolakel/agent-control/core/internal/controlplane"
	"github.com/serifcolakel/agent-control/core/internal/gitutils"
	"github.com/serifcolakel/agent-control/core/internal/models"
	"github.com/serifcolakel/agent-control/core/internal/notifications"
	"github.com/serifcolakel/agent-control/core/internal/provider"
	"github.com/serifcolakel/agent-control/core/internal/strategies"
	"github.com/serifcolakel/agent-control/core/internal/sysinfo"
)

type Router struct {
	projectRoot  string
	controlPlane *controlplane.ControlPlane
	manager      *agentmanager.AgentManager
	startTime    time.Time
}

func NewRouter(projectRoot string) *Router {
	cp, err := controlplane.NewControlPlane(projectRoot)
	if err != nil {
		slog.Warn("failed to create control plane", "error", err)
		cp = nil
	}
	return &Router{
		projectRoot:  projectRoot,
		controlPlane: cp,
		manager:      agentmanager.NewAgentManager(filepath.Join(projectRoot, "registry.json"), projectRoot),
		startTime:    time.Now(),
	}
}

func (rt *Router) SetupRoutes() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("/", rt.handleIndex)
	mux.HandleFunc("/api/health", rt.handleHealth)
	mux.HandleFunc("/api/stream", rt.handleStream)
	mux.HandleFunc("/api/version", rt.handleVersion)
	mux.HandleFunc("/api/sysinfo", rt.handleSysInfo)
	mux.HandleFunc("/api/agents", rt.handleAgents)
	mux.HandleFunc("/api/agents/states", rt.handleAgentStates)
	mux.HandleFunc("/api/fs/dirs", rt.handleDirectories)
	mux.HandleFunc("/api/settings", rt.handleSettings)
	mux.HandleFunc("/api/settings/cli-tools", rt.handleCLITools)
	mux.HandleFunc("/api/cli-install/status", rt.handleCLIInstallStatus)
	mux.HandleFunc("/api/cli-install", rt.handleCLIInstall)
	mux.HandleFunc("/api/cli-setup", rt.handleCLISetup)
	mux.HandleFunc("/api/cli-setup-all", rt.handleCLISetupAll)
	mux.HandleFunc("/api/secrets", rt.handleSecrets)
	mux.HandleFunc("/api/hooks", rt.handleHooks)
	mux.HandleFunc("/api/hooks/", rt.handleHooksByID)
	mux.HandleFunc("/api/skills", rt.handleSkills)
	mux.HandleFunc("/api/global-agents", rt.handleGlobalAgents)
	mux.HandleFunc("/api/git/projects", rt.handleGitProjects)
	mux.HandleFunc("/api/git/clone-sync", rt.handleGitCloneSync)
	mux.HandleFunc("/api/runtime-inspector", rt.handleRuntimeInspector)
	mux.HandleFunc("/api/prompts", rt.handlePrompts)
	mux.HandleFunc("/api/resolve-cli-path", rt.handleResolveCliPath)
	mux.HandleFunc("/api/cli-models", rt.handleCliModels)
	mux.HandleFunc("/api/test/notification", rt.handleTestNotification)
	mux.HandleFunc("/api/prompt/improve", rt.handlePromptImprove)

	mux.HandleFunc("/api/agents/", rt.handleAgentByID)
	mux.HandleFunc("/api/agent/", rt.handleAgentSingular)

	// GitHub OAuth endpoints
	mux.HandleFunc("/auth/github", rt.handleAuthGithub)
	mux.HandleFunc("/auth/github/callback", rt.handleAuthGithubCallback)
	mux.HandleFunc("/auth/logout", rt.handleAuthLogout)

	// Approvals endpoints
	mux.HandleFunc("/api/approvals", rt.handleGetApprovals)
	mux.HandleFunc("/api/approvals/", rt.handleRespondApproval)

	// Analytics endpoint
	mux.HandleFunc("/api/analytics", rt.handleGetAnalytics)

	// Pipelines endpoints
	mux.HandleFunc("/api/pipelines", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == "POST" {
			rt.handleCreatePipeline(w, r)
		} else {
			rt.handleGetPipelines(w, r)
		}
	})
	mux.HandleFunc("/api/pipelines/", rt.handleStartPipelineRun)

	return corsMiddleware(mux)
}

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin == "" {
			origin = "*"
		}
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		w.Header().Set("Vary", "Origin")
		if r.Method == "OPTIONS" {
			w.WriteHeader(204)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (rt *Router) sendJSON(w http.ResponseWriter, data any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(data)
}

func (rt *Router) sendError(w http.ResponseWriter, code int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

// --- GET / ---

func (rt *Router) handleIndex(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" || strings.HasPrefix(r.URL.Path, "/api/") {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/html")
	w.Write([]byte("<h1>Agent Control</h1><p>Use the React Native app (frontend/) to interact with agents.</p>"))
}

// --- Health / Stream / Version / SysInfo ---

func (rt *Router) handleHealth(w http.ResponseWriter, r *http.Request) {
	agentCount := 0
	if rt.controlPlane != nil {
		agents, _ := rt.controlPlane.ListAgents()
		agentCount = len(agents)
	}
	rt.sendJSON(w, map[string]any{
		"ok":             true,
		"agents":         agentCount,
		"uptime_seconds": time.Since(rt.startTime).Seconds(),
	})
}

func (rt *Router) handleStream(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	for {
		states := rt.manager.GetAllStates()
		data, _ := json.Marshal(states)
		fmt.Fprintf(w, "data: %s\n\n", data)
		flusher.Flush()
		time.Sleep(2 * time.Second)
	}
}

func (rt *Router) handleVersion(w http.ResponseWriter, r *http.Request) {
	rt.sendJSON(w, map[string]any{"version": time.Now().Unix()})
}

func (rt *Router) handleSysInfo(w http.ResponseWriter, r *http.Request) {
	info := sysinfo.GetSystemInfo("agentctrl", rt.projectRoot)
	rt.sendJSON(w, info)
}

// --- Agents ---

func (rt *Router) handleAgents(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case "GET":
		if rt.controlPlane == nil {
			rt.sendJSON(w, map[string]any{"items": []any{}})
			return
		}
		agents, err := rt.controlPlane.ListAgents()
		if err != nil {
			rt.sendError(w, 500, err.Error())
			return
		}
		rt.sendJSON(w, map[string]any{"items": agents})
	case "POST":
		if rt.controlPlane == nil {
			rt.sendError(w, 500, "control plane not available")
			return
		}
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			rt.sendError(w, 400, "invalid JSON")
			return
		}
		agent, err := rt.controlPlane.UpsertAgent(body)
		if err != nil {
			rt.sendError(w, 400, err.Error())
			return
		}
		rt.manager.ReloadConfig()
		fresh, _ := rt.controlPlane.FindAgent(agent["id"].(string))
		if fresh != nil {
			agent = fresh
		}
		rt.sendJSON(w, agent)
	default:
		http.Error(w, "method not allowed", 405)
	}
}

func (rt *Router) handleAgentStates(w http.ResponseWriter, r *http.Request) {
	rt.sendJSON(w, rt.manager.GetAllStates())
}

// --- Agent By ID ---

func (rt *Router) handleAgentSingular(w http.ResponseWriter, r *http.Request) {
	// /api/agent/{id}/... → /api/agents/{id}/...
	r.URL.Path = "/api/agents" + strings.TrimPrefix(r.URL.Path, "/api/agent")
	rt.handleAgentByID(w, r)
}

func (rt *Router) handleAgentByID(w http.ResponseWriter, r *http.Request) {
	if rt.controlPlane == nil {
		rt.sendError(w, 500, "control plane not available")
		return
	}

	path := strings.TrimPrefix(r.URL.Path, "/api/agents/")
	parts := strings.Split(path, "/")
	agentID := parts[0]
	resource := ""
	if len(parts) > 1 {
		resource = parts[1]
	}

	switch r.Method {
	case "GET":
		switch resource {
		case "states":
			rt.sendJSON(w, rt.manager.GetAllStates())
		case "prompt":
			prompt, err := rt.controlPlane.GetPrompt(agentID)
			if err != nil {
				rt.sendError(w, 404, err.Error())
				return
			}
			rt.sendJSON(w, prompt)
		case "docs":
			workingDir := r.URL.Query().Get("working_dir")
			rt.sendJSON(w, rt.controlPlane.GetAgentDocs(agentID, workingDir))
		case "tasks":
			source := r.URL.Query().Get("source")
			tasks, err := rt.controlPlane.ListTasks(agentID, source)
			if err != nil {
				rt.sendError(w, 404, err.Error())
				return
			}
			rt.sendJSON(w, tasks)
		case "runs":
			rt.handleAgentRuns(w, agentID)
		case "logstream":
			rt.handleAgentLogStream(w, r)
		case "preview-prompt":
			rt.handleAgentPreviewPrompt(w, agentID)
		case "task-preview":
			rt.handleAgentTaskPreview(w, agentID)
		default:
			agent, err := rt.controlPlane.FindAgent(agentID)
			if err != nil {
				rt.sendError(w, 500, err.Error())
				return
			}
			if agent == nil {
				rt.sendError(w, 404, "agent not found")
				return
			}
			rt.sendJSON(w, map[string]any{"agent": agent})
		}

	case "POST":
		switch resource {
		case "action":
			var body map[string]any
			json.NewDecoder(r.Body).Decode(&body)
			action, _ := body["action"].(string)
			result := rt.manager.PerformAction(agentID, action, body)
			// "uninstall" should also remove from DB and reload, not just stop
			if action == "uninstall" {
				rt.controlPlane.DeleteAgent(agentID)
				rt.manager.ReloadConfig()
			}
			rt.sendJSON(w, result)
		case "prompt":
			var body map[string]any
			json.NewDecoder(r.Body).Decode(&body)
			prompt, _ := body["prompt"].(string)
			result, err := rt.controlPlane.SetPrompt(agentID, prompt)
			if err != nil {
				rt.sendError(w, 400, err.Error())
				return
			}
			rt.sendJSON(w, result)
		case "docs":
			var body map[string]any
			json.NewDecoder(r.Body).Decode(&body)
			docs, _ := body["docs"].(string)
			result, err := rt.controlPlane.SetAgentDocs(agentID, docs)
			if err != nil {
				rt.sendError(w, 400, err.Error())
				return
			}
			rt.sendJSON(w, result)
		case "duplicate":
			var body map[string]any
			json.NewDecoder(r.Body).Decode(&body)
			newID, _ := body["new_id"].(string)
			result, err := rt.controlPlane.DuplicateAgent(agentID, newID)
			if err != nil {
				rt.sendError(w, 400, err.Error())
				return
			}
			rt.manager.ReloadConfig()
			rt.sendJSON(w, result)
		case "test-provider":
			rt.handleTestProvider(w, agentID)
		default:
			http.Error(w, "not found", 404)
		}

	case "PUT":
		if len(parts) == 1 || resource == "" {
			var body map[string]any
			json.NewDecoder(r.Body).Decode(&body)
			body["id"] = agentID
			agent, err := rt.controlPlane.UpsertAgent(body)
			if err != nil {
				rt.sendError(w, 400, err.Error())
				return
			}
			rt.manager.ReloadConfig()
			rt.sendJSON(w, agent)
			return
		}

	case "DELETE":
		result, err := rt.controlPlane.DeleteAgent(agentID)
		if err != nil {
			rt.sendError(w, 400, err.Error())
			return
		}
		rt.manager.ReloadConfig()
		rt.sendJSON(w, result)
	}
}

// Agent runs from SQLite state.db
func (rt *Router) handleAgentRuns(w http.ResponseWriter, agentID string) {
	dbPath := rt.manager.GetAgentDBPath(agentID)
	if dbPath == "" {
		rt.sendJSON(w, map[string]any{"items": []any{}, "agent_id": agentID, "db_found": false})
		return
	}
	if _, err := os.Stat(dbPath); err != nil {
		rt.sendJSON(w, map[string]any{"items": []any{}, "agent_id": agentID, "db_found": false})
		return
	}

	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		rt.sendError(w, 500, err.Error())
		return
	}
	defer db.Close()

	rows, err := db.Query(`
		SELECT task_identifier, provider, status, summary, COALESCE(error_text,''),
		       started_at, finished_at,
		       ROUND((julianday(finished_at) - julianday(started_at)) * 86400, 1) AS duration_s,
		       COALESCE(session_id, ''), COALESCE(run_meta, '')
		FROM runs WHERE agent_id = ?
		ORDER BY id DESC LIMIT 30`, agentID)
	if err != nil {
		rt.sendJSON(w, map[string]any{"items": []any{}, "agent_id": agentID, "db_found": true})
		return
	}
	defer rows.Close()

	var items []map[string]any
	for rows.Next() {
		var tident, provider, status, summary, errorText, startedAt, finishedAt, sessionID, runMeta string
		var duration float64
		if err := rows.Scan(&tident, &provider, &status, &summary, &errorText, &startedAt, &finishedAt, &duration, &sessionID, &runMeta); err == nil {
			var parsedMeta map[string]any
			if runMeta != "" {
				json.Unmarshal([]byte(runMeta), &parsedMeta)
			}
			items = append(items, map[string]any{
				"task_identifier": tident,
				"provider":        provider,
				"status":          status,
				"summary":         summary,
				"error_text":      errorText,
				"started_at":      startedAt,
				"finished_at":     finishedAt,
				"duration_s":      duration,
				"session_id":      sessionID,
				"run_meta":        parsedMeta,
			})
		}
	}
	rt.sendJSON(w, map[string]any{"items": items, "agent_id": agentID, "db_found": true})
}

func (rt *Router) handleAgentPreviewPrompt(w http.ResponseWriter, agentID string) {
	prompt, err := rt.controlPlane.GetPrompt(agentID)
	if err != nil {
		rt.sendError(w, 404, err.Error())
		return
	}
	raw, _ := prompt["prompt"].(string)
	agent, err := rt.controlPlane.FindAgent(agentID)
	if err != nil || agent == nil {
		agent = map[string]any{}
	}
	resolved := strategies.GetStrategy().BuildPrompt(
		models.Task{ID: agentID, Identifier: agentID, Title: "Preview"},
		models.MemoryContext{TaskID: agentID},
		map[string]any{"instruction": raw, "runtime": agent["runtime"]},
	)
	rt.sendJSON(w, map[string]any{"id": agentID, "prompt": resolved})
}

func (rt *Router) handleAgentTaskPreview(w http.ResponseWriter, agentID string) {
	result, err := rt.controlPlane.ListTasks(agentID, "local")
	if err != nil {
		rt.sendJSON(w, map[string]any{"items": []any{}})
		return
	}
	items, _ := result["items"].([]any)
	if items == nil {
		items = []any{}
	}
	rt.sendJSON(w, map[string]any{"items": items})
}

func (rt *Router) handleTestProvider(w http.ResponseWriter, agentID string) {
	cfg, err := config.LoadAgentConfig(agentID, filepath.Join(rt.projectRoot, "registry.json"))
	if err != nil {
		rt.sendJSON(w, map[string]any{"ok": false, "error": err.Error()})
		return
	}
	prov := provider.NewCliProviderAdapter(
		os.Getenv("AGENT_CLI_COMMAND"),
		cfg.TimeoutSeconds,
		cfg.TargetRepoDir,
	)
	start := time.Now()
	prompter := strategies.GetStrategy()
	task := models.Task{
		ID: "provider-validation", Identifier: "PROVIDER-VALIDATION",
		Title: "Provider validation",
		Description: prompter.ValidationDescription(
			map[string]any{"runtime": cfg.Runtime}, cfg.Provider,
		),
		Priority: 1, StateName: "Validation",
	}
	ctx := models.MemoryContext{TaskID: task.ID}
	result := prov.Run(task, ctx, "Write 'OK' and nothing else.")
	elapsed := time.Since(start).Seconds()

	rt.sendJSON(w, map[string]any{
		"ok":        result.Status == "completed",
		"exit_code": 0,
		"elapsed_s": elapsed,
		"command":   os.Getenv("AGENT_CLI_COMMAND"),
		"stdout":    result.Summary,
		"stderr":    result.RawOutput,
	})
}

// --- Directories ---

func (rt *Router) handleDirectories(w http.ResponseWriter, r *http.Request) {
	if rt.controlPlane == nil {
		rt.sendError(w, 500, "control plane not available")
		return
	}
	reqPath := r.URL.Query().Get("path")
	result, err := rt.controlPlane.ListDirectories(reqPath)
	if err != nil {
		rt.sendError(w, 400, err.Error())
		return
	}
	rt.sendJSON(w, result)
}

// --- Settings ---

func (rt *Router) handleSettings(w http.ResponseWriter, r *http.Request) {
	if rt.controlPlane == nil {
		rt.sendError(w, 500, "control plane not available")
		return
	}
	switch r.Method {
	case "GET":
		settings, _ := rt.controlPlane.GetSettings()
		rt.sendJSON(w, settings)
	case "POST":
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			rt.sendError(w, 400, "invalid JSON")
			return
		}
		items, ok := body["items"].(map[string]any)
		if !ok {
			items = body
		}
		result, err := rt.controlPlane.SetSettings(items)
		if err != nil {
			rt.sendError(w, 500, err.Error())
			return
		}
		rt.sendJSON(w, result)
	default:
		http.Error(w, "method not allowed", 405)
	}
}

// --- CLI Tools ---

func (rt *Router) handleCLITools(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case "GET":
		tools, err := config.GetCliTools()
		if err != nil {
			rt.sendError(w, 500, err.Error())
			return
		}
		rt.sendJSON(w, map[string]any{"items": tools})
	case "POST":
		var body struct {
			Items []config.CLITool `json:"items"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			rt.sendError(w, 400, "invalid JSON")
			return
		}
		cliToolsPath := filepath.Join("core", "data", "cli_tools.json")
		data, _ := json.MarshalIndent(body.Items, "", "  ")
		os.MkdirAll(filepath.Dir(cliToolsPath), 0755)
		if err := os.WriteFile(cliToolsPath, data, 0644); err != nil {
			rt.sendError(w, 500, err.Error())
			return
		}
		rt.sendJSON(w, map[string]any{"ok": true})
	default:
		http.Error(w, "method not allowed", 405)
	}
}

// --- CLI Install Status ---

func (rt *Router) handleResolveCliPath(w http.ResponseWriter, r *http.Request) {
	tool := r.URL.Query().Get("tool")
	if tool == "" {
		rt.sendError(w, 400, "tool parameter is required")
		return
	}
	info := provider.ToolInfoFor(tool)
	// Return the tool's default command template so the frontend doesn't
	// hardcode tool-specific flags (opencode uses "run", codex uses "exec", etc.)
	var defaultCmd string
	tools, _ := config.GetCliTools()
	for _, t := range tools {
		if t.ID == tool {
			defaultCmd = t.DefaultCmd
			break
		}
	}
	rt.sendJSON(w, map[string]any{
		"tool":        tool,
		"found":       info.Installed,
		"binary":      info.BinaryPath,
		"install_cmd": info.InstallCommand,
		"command":     defaultCmd,
	})
}

func (rt *Router) handleCliModels(w http.ResponseWriter, r *http.Request) {
	tool := r.URL.Query().Get("tool")
	providerFilter := r.URL.Query().Get("provider")
	if tool == "" {
		tool = providerFilter
	}
	if tool == "" {
		rt.sendJSON(w, map[string]any{"models": []string{}, "note": "provide ?tool=name"})
		return
	}
	info := provider.ToolInfoFor(tool)
	var modelsCmd string
	if info.BinaryPath != "" {
		modelsCmd = info.BinaryPath
	} else {
		modelsCmd = tool
	}
	models, _ := provider.ListModels(tool)
	rt.sendJSON(w, map[string]any{
		"tool":       tool,
		"installed":  info.Installed,
		"binary":     info.BinaryPath,
		"models":     models,
		"models_cmd": modelsCmd,
	})
}

func (rt *Router) handleCLIInstallStatus(w http.ResponseWriter, r *http.Request) {
	status := provider.AllToolsStatus()
	rt.sendJSON(w, status)
}

// --- CLI Install ---

func (rt *Router) handleCLIInstall(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, "method not allowed", 405)
		return
	}
	var body struct {
		ToolID string `json:"tool_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		rt.sendError(w, 400, "invalid JSON")
		return
	}
	if body.ToolID == "" {
		rt.sendError(w, 400, "tool_id is required")
		return
	}
	result := provider.InstallTool(body.ToolID, 120)
	rt.sendJSON(w, result)
}

// --- CLI Setup (post-install integration) ---

func (rt *Router) handleCLISetup(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, "method not allowed", 405)
		return
	}
	var body struct {
		ToolID string `json:"tool_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		rt.sendError(w, 400, "invalid JSON")
		return
	}
	if body.ToolID == "" {
		rt.sendError(w, 400, "tool_id is required")
		return
	}
	result := provider.SetupTool(body.ToolID, 300)
	rt.sendJSON(w, result)
}

func (rt *Router) handleCLISetupAll(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, "method not allowed", 405)
		return
	}
	var body struct {
		ToolIDs []string `json:"tool_ids"`
	}
	if r.ContentLength > 0 {
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			rt.sendError(w, 400, "invalid JSON")
			return
		}
	}
	results := provider.SetupAllTools(body.ToolIDs, 300)
	ok := true
	for _, res := range results {
		if !res.Success {
			ok = false
			break
		}
	}
	rt.sendJSON(w, map[string]any{"ok": ok, "results": results})
}

// --- Test Notification ---

func (rt *Router) handleTestNotification(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, "method not allowed", 405)
		return
	}
	notifications.SendTelegramMessage("🧪 *Test notification*\n\nAgent Control API is working correctly.", "", "")
	rt.sendJSON(w, map[string]any{"ok": true, "message": "test notification sent"})
}

// --- Prompt Improve ---

func (rt *Router) handlePromptImprove(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, "method not allowed", 405)
		return
	}
	var body struct {
		Prompt string `json:"prompt"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		rt.sendError(w, 400, "invalid JSON")
		return
	}
	if body.Prompt == "" {
		rt.sendError(w, 400, "prompt is required")
		return
	}

	// Try OpenRouter API
	apiKey := os.Getenv("OPENROUTER_API_KEY")
	if apiKey == "" {
		apiKey = os.Getenv("OPENAI_API_KEY")
	}
	if apiKey == "" {
		// Check control plane secrets
		if rt.controlPlane != nil {
			secrets, _ := rt.controlPlane.GetSecrets(true)
			if items, ok := secrets["items"].(map[string]string); ok {
				apiKey = items["OPENROUTER_API_KEY"]
				if apiKey == "" {
					apiKey = items["OPENAI_API_KEY"]
				}
			}
		}
	}

	if apiKey == "" {
		rt.sendJSON(w, map[string]any{
			"ok":       false,
			"error":    "OpenRouter/OpenAI API key not found. Set OPENROUTER_API_KEY or OPENAI_API_KEY env var.",
			"improved": "",
		})
		return
	}

	payload := map[string]any{
		"model": "openai/gpt-4o-mini",
		"messages": []map[string]string{
			{"role": "system", "content": "You are an expert prompt engineer. Improve the given prompt for clarity, specificity, and effectiveness. Return ONLY the improved prompt, no explanation."},
			{"role": "user", "content": body.Prompt},
		},
		"temperature": 0.3,
	}
	data, _ := json.Marshal(payload)
	resp, err := http.Post(
		"https://openrouter.ai/api/v1/chat/completions",
		"application/json",
		bytes.NewReader(data),
	)
	if err != nil {
		rt.sendJSON(w, map[string]any{"ok": false, "error": err.Error(), "improved": ""})
		return
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 65536))
	var result map[string]any
	json.Unmarshal(respBody, &result)

	choices, _ := result["choices"].([]any)
	if len(choices) > 0 {
		if msg, ok := choices[0].(map[string]any); ok {
			if content, ok := msg["message"].(map[string]any); ok {
				improved, _ := content["content"].(string)
				rt.sendJSON(w, map[string]any{"ok": true, "improved": improved})
				return
			}
		}
	}
	rt.sendJSON(w, map[string]any{
		"ok":       false,
		"error":    "failed to parse OpenRouter response",
		"improved": "",
		"raw":      string(respBody),
	})
}

// --- Secrets ---

func (rt *Router) handleSecrets(w http.ResponseWriter, r *http.Request) {
	if rt.controlPlane == nil {
		rt.sendError(w, 500, "control plane not available")
		return
	}
	switch r.Method {
	case "GET":
		reveal := r.URL.Query().Get("reveal") == "true"
		secrets, _ := rt.controlPlane.GetSecrets(reveal)
		rt.sendJSON(w, secrets)
	case "POST":
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			rt.sendError(w, 400, "invalid JSON")
			return
		}
		items, ok := body["items"].(map[string]any)
		if !ok {
			items = body
		}
		result, err := rt.controlPlane.SetSecrets(items)
		if err != nil {
			rt.sendError(w, 500, err.Error())
			return
		}
		rt.sendJSON(w, result)
	default:
		http.Error(w, "method not allowed", 405)
	}
}

// --- Hooks ---

func (rt *Router) handleHooks(w http.ResponseWriter, r *http.Request) {
	if rt.controlPlane == nil {
		rt.sendError(w, 500, "control plane not available")
		return
	}
	switch r.Method {
	case "GET":
		agentID := r.URL.Query().Get("agent_id")
		hooks, err := rt.controlPlane.ListHooks(agentID)
		if err != nil {
			rt.sendError(w, 500, err.Error())
			return
		}
		rt.sendJSON(w, map[string]any{"items": hooks})
	case "POST":
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			rt.sendError(w, 400, "invalid JSON")
			return
		}
		result, err := rt.controlPlane.UpsertHook(body)
		if err != nil {
			rt.sendError(w, 400, err.Error())
			return
		}
		rt.sendJSON(w, map[string]any{"ok": true, "hook": result})
	default:
		http.Error(w, "method not allowed", 405)
	}
}

// --- Hooks by ID (PUT/DELETE) ---

func (rt *Router) handleHooksByID(w http.ResponseWriter, r *http.Request) {
	if rt.controlPlane == nil {
		rt.sendError(w, 500, "control plane not available")
		return
	}
	hookID := strings.TrimPrefix(r.URL.Path, "/api/hooks/")
	if hookID == "" {
		http.NotFound(w, r)
		return
	}

	switch r.Method {
	case "PUT":
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			rt.sendError(w, 400, "invalid JSON")
			return
		}
		body["id"] = hookID
		result, err := rt.controlPlane.UpsertHook(body)
		if err != nil {
			rt.sendError(w, 400, err.Error())
			return
		}
		rt.sendJSON(w, map[string]any{"ok": true, "hook": result})

	case "DELETE":
		_, err := rt.controlPlane.GetHook(hookID)
		if err != nil {
			rt.sendError(w, 404, err.Error())
			return
		}
		result, err := rt.controlPlane.DeleteHook(hookID)
		if err != nil {
			rt.sendError(w, 400, err.Error())
			return
		}
		rt.sendJSON(w, result)

	default:
		http.Error(w, "method not allowed", 405)
	}
}

// --- Skills ---

func (rt *Router) handleSkills(w http.ResponseWriter, r *http.Request) {
	globalRoot := filepath.Join(os.Getenv("HOME"), ".agents", "skills")
	switch r.Method {
	case "POST":
		var body struct {
			Name        string `json:"name"`
			Description string `json:"description"`
			Content     string `json:"content"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			rt.sendError(w, 400, "invalid JSON")
			return
		}
		name := strings.TrimSpace(body.Name)
		if name == "" {
			rt.sendError(w, 400, "name is required")
			return
		}
		if strings.TrimSpace(body.Content) == "" {
			rt.sendError(w, 400, "content is required")
			return
		}
		slug := slugify(name)
		if slug == "" {
			rt.sendError(w, 400, "invalid skill name")
			return
		}
		dir := filepath.Join(globalRoot, slug)
		if err := os.MkdirAll(dir, 0o755); err != nil {
			rt.sendError(w, 500, err.Error())
			return
		}
		var b strings.Builder
		b.WriteString("---\n")
		b.WriteString("name: " + name + "\n")
		if desc := strings.TrimSpace(body.Description); desc != "" {
			b.WriteString("description: " + desc + "\n")
		}
		b.WriteString("---\n\n")
		b.WriteString(strings.TrimRight(body.Content, "\n"))
		b.WriteString("\n")
		path := filepath.Join(dir, "SKILL.md")
		if err := os.WriteFile(path, []byte(b.String()), 0o644); err != nil {
			rt.sendError(w, 500, err.Error())
			return
		}
		rt.sendJSON(w, map[string]any{"ok": true, "name": slug, "path": path})
		return
	case "DELETE":
		name := strings.TrimSpace(r.URL.Query().Get("name"))
		slug := slugify(name)
		if slug == "" {
			rt.sendError(w, 400, "name parameter is required")
			return
		}
		dir := filepath.Join(globalRoot, slug)
		if err := os.RemoveAll(dir); err != nil {
			rt.sendError(w, 500, err.Error())
			return
		}
		rt.sendJSON(w, map[string]any{"ok": true})
		return
	}

	searchRoots := []string{
		filepath.Join(rt.projectRoot, ".agents", "skills"),
		globalRoot,
	}
	var items []map[string]any
	seen := map[string]bool{}
	for _, root := range searchRoots {
		entries, err := os.ReadDir(root)
		if err != nil {
			continue
		}
		for _, e := range entries {
			if !e.IsDir() || strings.HasPrefix(e.Name(), ".") {
				continue
			}
			if seen[e.Name()] {
				continue
			}
			seen[e.Name()] = true
			skillDir := filepath.Join(root, e.Name())
			skillMD := filepath.Join(skillDir, "SKILL.md")
			description := ""
			if data, err := os.ReadFile(skillMD); err == nil {
				description = string(data)
				if len(description) > 240 {
					description = description[:240]
				}
			}
			items = append(items, map[string]any{
				"name":        e.Name(),
				"path":        skillDir,
				"source":      root,
				"description": description,
			})
		}
	}
	rt.sendJSON(w, map[string]any{"items": items})
}

func slugify(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	var b strings.Builder
	lastDash := false
	for _, r := range s {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '.', r == '_':
			b.WriteRune(r)
			lastDash = false
		case r == ' ' || r == '-' || r == '/':
			if !lastDash && b.Len() > 0 {
				b.WriteByte('-')
				lastDash = true
			}
		}
	}
	return strings.Trim(b.String(), "-.")
}

// --- Global CLI agents ---

func (rt *Router) handleGlobalAgents(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case "GET":
		tool := r.URL.Query().Get("tool")
		if tool != "" {
			agents, err := cliagents.List(tool)
			if err != nil {
				rt.sendError(w, 400, err.Error())
				return
			}
			rt.sendJSON(w, map[string]any{"items": agents, "tool": tool})
			return
		}
		grouped := map[string]any{}
		for _, t := range cliagents.SupportedTools {
			agents, _ := cliagents.List(t)
			grouped[t] = agents
		}
		rt.sendJSON(w, map[string]any{"tools": cliagents.SupportedTools, "items": grouped})
	case "POST":
		var body cliagents.Agent
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			rt.sendError(w, 400, "invalid JSON")
			return
		}
		saved, err := cliagents.Save(body)
		if err != nil {
			rt.sendError(w, 400, err.Error())
			return
		}
		rt.sendJSON(w, map[string]any{"ok": true, "agent": saved})
	case "DELETE":
		tool := r.URL.Query().Get("tool")
		name := r.URL.Query().Get("name")
		if tool == "" || name == "" {
			rt.sendError(w, 400, "tool and name are required")
			return
		}
		if err := cliagents.Delete(tool, name); err != nil {
			rt.sendError(w, 400, err.Error())
			return
		}
		rt.sendJSON(w, map[string]any{"ok": true})
	default:
		http.Error(w, "method not allowed", 405)
	}
}

// --- Git Projects ---

func (rt *Router) handleGitProjects(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case "GET":
		rt.sendJSON(w, map[string]any{"ok": true, "projects": []any{}})
	case "DELETE":
		pathStr := r.URL.Query().Get("path")
		if pathStr == "" {
			rt.sendError(w, 400, "path parameter is required")
			return
		}
		resolved := filepath.Join(rt.projectRoot, pathStr)
		if _, err := os.Stat(resolved); err == nil {
			os.RemoveAll(resolved)
		}
		rt.sendJSON(w, map[string]any{"ok": true})
	case "POST":
		var body map[string]any
		json.NewDecoder(r.Body).Decode(&body)
		repo, _ := body["repo"].(string)
		branch, _ := body["branch"].(string)
		targetDir, _ := body["target_dir"].(string)
		if branch == "" {
			branch = "main"
		}
		if targetDir == "" {
			rt.sendError(w, 400, "target_dir is required")
			return
		}
		targetPath := targetDir
		if !filepath.IsAbs(targetPath) {
			targetPath = filepath.Join(rt.projectRoot, targetPath)
		}
		result := gitutils.CloneAndCheckoutRepo(repo, branch, targetPath)
		rt.sendJSON(w, result)
	default:
		http.Error(w, "method not allowed", 405)
	}
}

// --- Git Clone Sync ---

func (rt *Router) handleGitCloneSync(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, "method not allowed", 405)
		return
	}
	var body map[string]any
	json.NewDecoder(r.Body).Decode(&body)

	repo, _ := body["repo"].(string)
	branch, _ := body["branch"].(string)
	targetDir, _ := body["target_dir"].(string)
	if branch == "" {
		branch = "main"
	}

	if repo == "" || targetDir == "" {
		rt.sendError(w, 400, "repo and target_dir are required")
		return
	}
	targetPath := targetDir
	if !filepath.IsAbs(targetPath) {
		targetPath = filepath.Join(rt.projectRoot, targetPath)
	}
	result := gitutils.CloneAndCheckoutRepo(repo, branch, targetPath)
	rt.sendJSON(w, result)
}

// --- Prompts (DB-backed) ---

func (rt *Router) handlePrompts(w http.ResponseWriter, r *http.Request) {
	if rt.controlPlane == nil {
		rt.sendJSON(w, map[string]any{"items": []any{}})
		return
	}
	agents, err := rt.controlPlane.ListAgents()
	if err != nil {
		rt.sendJSON(w, map[string]any{"items": []any{}})
		return
	}
	var items []map[string]any
	for _, a := range agents {
		id, _ := a["id"].(string)
		if id == "" {
			continue
		}
		prompt, err := rt.controlPlane.GetPrompt(id)
		if err != nil {
			continue
		}
		if p, ok := prompt["prompt"].(string); ok && p != "" {
			items = append(items, map[string]any{
				"name":    id + ".md",
				"content": p,
			})
		}
	}
	rt.sendJSON(w, map[string]any{"items": items})
}

// --- Runtime Inspector ---

func (rt *Router) handleRuntimeInspector(w http.ResponseWriter, r *http.Request) {
	rt.sendJSON(w, rt.manager.GetRuntimeInspector())
}

// --- GitHub OAuth Authentication ---

func (rt *Router) getSecret(key string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	if rt.controlPlane != nil {
		secrets, _ := rt.controlPlane.GetSecrets(true)
		if items, ok := secrets["items"].(map[string]string); ok {
			return items[key]
		}
	}
	return ""
}

func (rt *Router) handleAuthGithub(w http.ResponseWriter, r *http.Request) {
	clientID := rt.getSecret("GITHUB_CLIENT_ID")
	if clientID == "" {
		rt.sendError(w, 500, "GITHUB_CLIENT_ID not configured")
		return
	}

	platform := r.URL.Query().Get("platform")
	if platform == "" {
		platform = "web"
	}
	redirectURI := r.URL.Query().Get("redirect_uri")
	state := fmt.Sprintf("platform=%s&redirect_uri=%s", platform, redirectURI)

	authURL := fmt.Sprintf("https://github.com/login/oauth/authorize?client_id=%s&scope=read:user,repo&state=%s",
		clientID, state)

	http.Redirect(w, r, authURL, http.StatusTemporaryRedirect)
}

func (rt *Router) handleAuthGithubCallback(w http.ResponseWriter, r *http.Request) {
	code := r.URL.Query().Get("code")
	state := r.URL.Query().Get("state")
	if code == "" {
		rt.sendError(w, 400, "code parameter is missing")
		return
	}

	platform := "web"
	reqRedirectURI := ""
	if state != "" {
		parts := strings.Split(state, "&")
		for _, part := range parts {
			kv := strings.SplitN(part, "=", 2)
			if len(kv) == 2 {
				if kv[0] == "platform" {
					platform = kv[1]
				} else if kv[0] == "redirect_uri" {
					reqRedirectURI = kv[1]
				}
			}
		}
	}

	clientID := rt.getSecret("GITHUB_CLIENT_ID")
	clientSecret := rt.getSecret("GITHUB_CLIENT_SECRET")
	if clientID == "" || clientSecret == "" {
		rt.sendError(w, 500, "GitHub OAuth credentials not configured")
		return
	}

	tokenReqBody, _ := json.Marshal(map[string]string{
		"client_id":     clientID,
		"client_secret": clientSecret,
		"code":          code,
	})

	req, err := http.NewRequest("POST", "https://github.com/login/oauth/access_token", bytes.NewBuffer(tokenReqBody))
	if err != nil {
		rt.sendError(w, 500, err.Error())
		return
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	client := &http.Client{Timeout: 15 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		rt.sendError(w, 500, "failed to contact GitHub: "+err.Error())
		return
	}
	defer resp.Body.Close()

	var tokenResp struct {
		AccessToken string `json:"access_token"`
		Error       string `json:"error"`
		ErrorDesc   string `json:"error_description"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&tokenResp); err != nil {
		rt.sendError(w, 500, "failed to decode token response: "+err.Error())
		return
	}

	if tokenResp.Error != "" {
		rt.sendError(w, 400, "GitHub OAuth error: "+tokenResp.ErrorDesc)
		return
	}

	userReq, _ := http.NewRequest("GET", "https://api.github.com/user", nil)
	userReq.Header.Set("Authorization", "Bearer "+tokenResp.AccessToken)
	userReq.Header.Set("Accept", "application/vnd.github+json")

	userResp, err := client.Do(userReq)
	if err != nil {
		rt.sendError(w, 500, "failed to get user details: "+err.Error())
		return
	}
	defer userResp.Body.Close()

	var ghUser map[string]any
	if err := json.NewDecoder(userResp.Body).Decode(&ghUser); err != nil {
		rt.sendError(w, 500, "failed to decode user details: "+err.Error())
		return
	}

	login, _ := ghUser["login"].(string)
	if login == "" {
		rt.sendError(w, 500, "failed to fetch GitHub login username")
		return
	}

	name, _ := ghUser["name"].(string)
	avatar, _ := ghUser["avatar_url"].(string)

	profile := map[string]string{
		"login":  login,
		"name":   name,
		"avatar": avatar,
		"token":  tokenResp.AccessToken,
	}

	profileJSON, _ := json.Marshal(profile)
	b64Profile := base64.StdEncoding.EncodeToString(profileJSON)

	if platform == "mobile" {
		targetURL := fmt.Sprintf("agent-control://auth-callback?user=%s", b64Profile)
		http.Redirect(w, r, targetURL, http.StatusTemporaryRedirect)
		return
	}

	http.SetCookie(w, &http.Cookie{
		Name:    "github_user",
		Value:   b64Profile,
		Path:    "/",
		Expires: time.Now().Add(30 * 24 * time.Hour),
		MaxAge:  86400 * 30,
	})

	frontendURL := reqRedirectURI
	if frontendURL == "" {
		frontendURL = "http://localhost:8081"
		if strings.Contains(r.Host, "localhost:8080") || strings.Contains(r.Host, "127.0.0.1:8080") {
			frontendURL = "/"
		}
	}
	http.Redirect(w, r, frontendURL, http.StatusTemporaryRedirect)
}

func (rt *Router) handleAuthLogout(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{
		Name:    "github_user",
		Value:   "",
		Path:    "/",
		Expires: time.Unix(0, 0),
		MaxAge:  -1,
	})

	redirectURI := r.URL.Query().Get("redirect_uri")
	if redirectURI == "" {
		redirectURI = "http://localhost:8081"
		if strings.Contains(r.Host, "localhost:8080") || strings.Contains(r.Host, "127.0.0.1:8080") {
			redirectURI = "/"
		}
	}
	http.Redirect(w, r, redirectURI, http.StatusTemporaryRedirect)
}

func (rt *Router) handleGetApprovals(w http.ResponseWriter, r *http.Request) {
	if rt.controlPlane == nil {
		rt.sendError(w, 500, "Control plane database not initialized")
		return
	}
	list, err := rt.controlPlane.GetPendingApprovals()
	if err != nil {
		rt.sendError(w, 500, "failed to query pending approvals: "+err.Error())
		return
	}
	rt.sendJSON(w, list)
}

func (rt *Router) handleRespondApproval(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		rt.sendError(w, 405, "Method not allowed")
		return
	}
	path := strings.TrimPrefix(r.URL.Path, "/api/approvals/")
	parts := strings.Split(path, "/")
	if len(parts) == 0 || parts[0] == "" {
		rt.sendError(w, 400, "Missing approval ID")
		return
	}
	approvalID := parts[0]

	var body struct {
		Action string `json:"action"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		rt.sendError(w, 400, "Invalid JSON body: "+err.Error())
		return
	}

	if rt.controlPlane == nil {
		rt.sendError(w, 500, "Control plane database not initialized")
		return
	}

	err := rt.controlPlane.RespondToApproval(approvalID, body.Action)
	if err != nil {
		rt.sendError(w, 500, "failed to respond to approval: "+err.Error())
		return
	}

	rt.sendJSON(w, map[string]any{"success": true})
}

func (rt *Router) handleAgentLogStream(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api/agents/")
	parts := strings.Split(path, "/")
	if len(parts) < 2 || parts[1] != "logstream" {
		rt.sendError(w, 400, "Invalid route")
		return
	}
	agentID := parts[0]

	logPath := rt.manager.GetAgentLogPath(agentID)
	if logPath == "" {
		rt.sendError(w, 404, "Agent log path not found")
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("Access-Control-Allow-Origin", "*")

	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "Streaming unsupported", http.StatusInternalServerError)
		return
	}

	var file *os.File
	var err error
	file, err = os.Open(logPath)
	if err != nil {
		fmt.Fprintf(w, "data: \"Log file not found. Waiting for agent execution...\"\n\n")
		flusher.Flush()
	} else {
		defer file.Close()
		stat, err := file.Stat()
		if err == nil {
			if stat.Size() > 5000 {
				file.Seek(-5000, io.SeekEnd)
			}
		}
	}

	var reader *bufio.Reader
	if file != nil {
		reader = bufio.NewReader(file)
	}

	ticker := time.NewTicker(300 * time.Millisecond)
	defer ticker.Stop()
	flusher.Flush()

	for {
		select {
		case <-r.Context().Done():
			return
		case <-ticker.C:
			if file == nil {
				file, err = os.Open(logPath)
				if err != nil {
					continue
				}
				reader = bufio.NewReader(file)
			}

			for {
				line, err := reader.ReadString('\n')
				if err != nil {
					if err == io.EOF {
						break
					}
					break
				}
				line = strings.TrimRight(line, "\r\n")
				jsonBytes, _ := json.Marshal(line)
				fmt.Fprintf(w, "data: %s\n\n", string(jsonBytes))
				flusher.Flush()
			}
		}
	}
}

func (rt *Router) handleGetAnalytics(w http.ResponseWriter, r *http.Request) {
	db, err := sql.Open("sqlite", config.CtrlPlaneDBPath())
	if err != nil {
		rt.sendError(w, 500, "failed to open database: "+err.Error())
		return
	}
	defer db.Close()

	rows, err := db.Query(`
		SELECT status, agent_id, run_meta
		FROM runs`)
	if err != nil {
		rt.sendError(w, 500, "failed to query runs for analytics: "+err.Error())
		return
	}
	defer rows.Close()

	totalRuns := 0
	statusCounts := make(map[string]int)
	agentCounts := make(map[string]int)
	var totalPrompt, totalCompletion, totalTokens int
	var totalCost float64

	for rows.Next() {
		var status, agentID, runMeta string
		if err := rows.Scan(&status, &agentID, &runMeta); err == nil {
			totalRuns++
			statusCounts[status]++
			agentCounts[agentID]++

			if runMeta != "" {
				var meta map[string]any
				if err := json.Unmarshal([]byte(runMeta), &meta); err == nil {
					var pt, ct, tt int
					if val, ok := meta["prompt_tokens"].(float64); ok {
						pt = int(val)
					}
					if val, ok := meta["completion_tokens"].(float64); ok {
						ct = int(val)
					}
					if val, ok := meta["total_tokens"].(float64); ok {
						tt = int(val)
					}
					model, _ := meta["model"].(string)

					totalPrompt += pt
					totalCompletion += ct
					totalTokens += tt

					if pt > 0 || ct > 0 {
						totalCost += estimateCost(model, pt, ct)
					} else if tt > 0 {
						totalCost += estimateCost(model, tt/2, tt/2)
					}
				}
			}
		}
	}

	rt.sendJSON(w, map[string]any{
		"total_runs":               totalRuns,
		"status_counts":            statusCounts,
		"runs_by_agent":            agentCounts,
		"total_prompt_tokens":      totalPrompt,
		"total_completion_tokens":  totalCompletion,
		"total_tokens":             totalTokens,
		"total_estimated_cost_usd": totalCost,
	})
}

func estimateCost(model string, inputTokens, outputTokens int) float64 {
	model = strings.ToLower(model)
	var inputRate, outputRate float64
	if strings.Contains(model, "sonnet") || strings.Contains(model, "claude-3-5") {
		inputRate = 3.0 / 1_000_000
		outputRate = 15.0 / 1_000_000
	} else if strings.Contains(model, "haiku") {
		inputRate = 0.25 / 1_000_000
		outputRate = 1.25 / 1_000_000
	} else if strings.Contains(model, "gpt-4o-mini") {
		inputRate = 0.15 / 1_000_000
		outputRate = 0.60 / 1_000_000
	} else if strings.Contains(model, "gpt-4o") {
		inputRate = 2.50 / 1_000_000
		outputRate = 10.00 / 1_000_000
	} else {
		inputRate = 1.50 / 1_000_000
		outputRate = 5.00 / 1_000_000
	}
	return (float64(inputTokens) * inputRate) + (float64(outputTokens) * outputRate)
}

func (rt *Router) handleGetPipelines(w http.ResponseWriter, r *http.Request) {
	db, err := sql.Open("sqlite", config.CtrlPlaneDBPath())
	if err != nil {
		rt.sendError(w, 500, err.Error())
		return
	}
	defer db.Close()

	rows, err := db.Query("SELECT id, name, description, steps_json, created_at FROM pipelines ORDER BY created_at DESC")
	if err != nil {
		rt.sendError(w, 500, "query pipelines: "+err.Error())
		return
	}
	defer rows.Close()

	var list []map[string]any
	for rows.Next() {
		var id, name, description, stepsJSON, createdAt string
		if err := rows.Scan(&id, &name, &description, &stepsJSON, &createdAt); err == nil {
			var steps []any
			json.Unmarshal([]byte(stepsJSON), &steps)
			list = append(list, map[string]any{
				"id":          id,
				"name":        name,
				"description": description,
				"steps":       steps,
				"created_at":  createdAt,
			})
		}
	}
	rt.sendJSON(w, list)
}

func (rt *Router) handleCreatePipeline(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		rt.sendError(w, 405, "Method not allowed")
		return
	}

	var body struct {
		Name        string           `json:"name"`
		Description string           `json:"description"`
		Steps       []map[string]any `json:"steps"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		rt.sendError(w, 400, "invalid JSON: "+err.Error())
		return
	}

	if body.Name == "" || len(body.Steps) == 0 {
		rt.sendError(w, 400, "name and steps are required")
		return
	}

	if rt.controlPlane == nil {
		rt.sendError(w, 500, "Control plane not available")
		return
	}

	id, err := rt.controlPlane.CreatePipeline(body.Name, body.Description, body.Steps)
	if err != nil {
		rt.sendError(w, 500, "failed to create pipeline: "+err.Error())
		return
	}

	rt.sendJSON(w, map[string]any{"id": id, "success": true})
}

func (rt *Router) handleStartPipelineRun(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		rt.sendError(w, 405, "Method not allowed")
		return
	}

	path := strings.TrimPrefix(r.URL.Path, "/api/pipelines/")
	parts := strings.Split(path, "/")
	if len(parts) < 2 || parts[1] != "run" {
		rt.sendError(w, 400, "Invalid route")
		return
	}
	pipelineID := parts[0]

	var body struct {
		TaskTitle       string `json:"task_title"`
		TaskDescription string `json:"task_description"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		rt.sendError(w, 400, "invalid JSON: "+err.Error())
		return
	}

	db, err := sql.Open("sqlite", config.CtrlPlaneDBPath())
	if err != nil {
		rt.sendError(w, 500, err.Error())
		return
	}
	defer db.Close()

	var stepsJSON string
	err = db.QueryRow("SELECT steps_json FROM pipelines WHERE id = ?", pipelineID).Scan(&stepsJSON)
	if err != nil {
		if err == sql.ErrNoRows {
			rt.sendError(w, 404, "pipeline not found")
		} else {
			rt.sendError(w, 500, "query pipeline: "+err.Error())
		}
		return
	}

	var steps []map[string]any
	if err := json.Unmarshal([]byte(stepsJSON), &steps); err != nil || len(steps) == 0 {
		rt.sendError(w, 500, "invalid pipeline steps")
		return
	}

	firstAgentID, _ := steps[0]["agent_id"].(string)
	if firstAgentID == "" {
		rt.sendError(w, 500, "invalid first step agent ID")
		return
	}

	runID := "pr_" + randHex(12)
	agentsDir := filepath.Join(rt.projectRoot, "data", "agents")
	firstTasksDir := filepath.Join(agentsDir, firstAgentID, "tasks", "todo")
	os.MkdirAll(firstTasksDir, 0755)

	newTaskPath := filepath.Join(firstTasksDir, fmt.Sprintf("pl-%s-step-1.md", runID))
	newTaskContent := fmt.Sprintf(`---
id: pl-%s-step-1
title: %s (Pipeline Step 1)
---
%s
`, runID, body.TaskTitle, body.TaskDescription)

	if err := os.WriteFile(newTaskPath, []byte(newTaskContent), 0644); err != nil {
		rt.sendError(w, 500, "failed to create task file: "+err.Error())
		return
	}

	_, err = db.Exec(`
		INSERT INTO pipeline_runs (id, pipeline_id, status, current_step, task_id)
		VALUES (?, ?, 'running', 1, ?)`,
		runID, pipelineID, newTaskPath)
	if err != nil {
		rt.sendError(w, 500, "failed to record pipeline run: "+err.Error())
		return
	}

	rt.sendJSON(w, map[string]any{"run_id": runID, "success": true})
}

const hexChars = "0123456789abcdef"

func randHex(n int) string {
	b := make([]byte, n)
	for i := range b {
		b[i] = hexChars[(time.Now().UnixNano()+int64(i))%int64(len(hexChars))]
	}
	return string(b)
}
