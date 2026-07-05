package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "modernc.org/sqlite"

	"github.com/serifcolakel/agent-control/core/internal/agentmanager"
	"github.com/serifcolakel/agent-control/core/internal/config"
	"github.com/serifcolakel/agent-control/core/internal/controlplane"
	"github.com/serifcolakel/agent-control/core/internal/gitutils"
	"github.com/serifcolakel/agent-control/core/internal/provider"
	"github.com/serifcolakel/agent-control/core/internal/sysinfo"
)

type Router struct {
	projectRoot  string
	templatePath string
	controlPlane *controlplane.ControlPlane
	manager      *agentmanager.AgentManager
	startTime    time.Time
}

func NewRouter(projectRoot, templatePath string) *Router {
	cp, err := controlplane.NewControlPlane(projectRoot)
	if err != nil {
		slog.Warn("failed to create control plane", "error", err)
		cp = nil
	}
	return &Router{
		projectRoot:  projectRoot,
		templatePath: templatePath,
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
	mux.HandleFunc("/api/secrets", rt.handleSecrets)
	mux.HandleFunc("/api/hooks", rt.handleHooks)
	mux.HandleFunc("/api/hooks/", rt.handleHooksByID)
	mux.HandleFunc("/api/skills", rt.handleSkills)
	mux.HandleFunc("/api/git/projects", rt.handleGitProjects)
	mux.HandleFunc("/api/git/clone-sync", rt.handleGitCloneSync)
	mux.HandleFunc("/api/runtime-inspector", rt.handleRuntimeInspector)
	mux.HandleFunc("/api/prompts", rt.handlePrompts)

	mux.HandleFunc("/api/agents/", rt.handleAgentByID)

	// Static assets (templates/, assets/)
	assetsDir := filepath.Join(rt.projectRoot, "assets")
	if info, err := os.Stat(assetsDir); err == nil && info.IsDir() {
		mux.Handle("/assets/", http.StripPrefix("/assets/", http.FileServer(http.Dir(assetsDir))))
	}
	templatesDir := filepath.Join(rt.projectRoot, "templates")
	if info, err := os.Stat(templatesDir); err == nil && info.IsDir() {
		mux.Handle("/templates/", http.StripPrefix("/templates/", http.FileServer(http.Dir(templatesDir))))
	}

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
	data, err := os.ReadFile(rt.templatePath)
	if err != nil {
		w.Header().Set("Content-Type", "text/html")
		w.Write([]byte("<h1>Agent Control Office</h1><p>Template not found</p>"))
		return
	}
	w.Header().Set("Content-Type", "text/html")
	w.Write(data)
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
		time.Sleep(5 * time.Second)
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
		rt.sendJSON(w, map[string]any{"ok": true, "agent": agent})
	default:
		http.Error(w, "method not allowed", 405)
	}
}

func (rt *Router) handleAgentStates(w http.ResponseWriter, r *http.Request) {
	rt.sendJSON(w, rt.manager.GetAllStates())
}

// --- Agent By ID ---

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
			rt.sendJSON(w, map[string]any{"ok": true, "agent": agent})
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
		       ROUND((julianday(finished_at) - julianday(started_at)) * 86400, 1) AS duration_s
		FROM runs WHERE agent_id = ?
		ORDER BY id DESC LIMIT 30`, agentID)
	if err != nil {
		rt.sendJSON(w, map[string]any{"items": []any{}, "agent_id": agentID, "db_found": true})
		return
	}
	defer rows.Close()

	var items []map[string]any
	for rows.Next() {
		var tident, provider, status, summary, errorText, startedAt, finishedAt string
		var duration float64
		if err := rows.Scan(&tident, &provider, &status, &summary, &errorText, &startedAt, &finishedAt, &duration); err == nil {
			items = append(items, map[string]any{
				"task_identifier": tident,
				"provider":        provider,
				"status":          status,
				"summary":         summary,
				"error_text":      errorText,
				"started_at":      startedAt,
				"finished_at":     finishedAt,
				"duration_s":      duration,
			})
		}
	}
	rt.sendJSON(w, map[string]any{"items": items, "agent_id": agentID, "db_found": true})
}

// Test provider: runs one-shot validation with the agent's CLI command
func (rt *Router) handleTestProvider(w http.ResponseWriter, agentID string) {
	agents, err := rt.controlPlane.ListAgents()
	if err != nil {
		rt.sendError(w, 500, err.Error())
		return
	}
	var agent map[string]any
	for _, a := range agents {
		if a["id"] == agentID {
			agent = a
			break
		}
	}
	if agent == nil {
		rt.sendError(w, 404, "agent not found")
		return
	}
	rt.sendJSON(w, map[string]any{
		"ok":    false,
		"error": "test-provider not yet available via Go office; use 'agent-ctrl runner --validate-provider'",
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
		cliToolsPath := filepath.Join("engine", "data", "cli_tools.json")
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
	searchRoots := []string{
		filepath.Join(rt.projectRoot, ".agents", "skills"),
		filepath.Join(os.Getenv("HOME"), ".agents", "skills"),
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
