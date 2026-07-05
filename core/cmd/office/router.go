package main

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/serifcolakel/agent-control/core/internal/agentmanager"
	"github.com/serifcolakel/agent-control/core/internal/config"
	"github.com/serifcolakel/agent-control/core/internal/controlplane"
	"github.com/serifcolakel/agent-control/core/internal/provider"
	"github.com/serifcolakel/agent-control/core/internal/sysinfo"
)

// Router holds dependencies for HTTP route handlers.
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

	// Static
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
	mux.HandleFunc("/api/secrets", rt.handleSecrets)
	mux.HandleFunc("/api/hooks", rt.handleHooks)
	mux.HandleFunc("/api/skills", rt.handleSkills)
	mux.HandleFunc("/api/git/projects", rt.handleGitProjects)
	mux.HandleFunc("/api/runtime-inspector", rt.handleRuntimeInspector)
	mux.HandleFunc("/api/prompts", rt.handlePrompts)

	// Agent sub-routes
	mux.HandleFunc("/api/agents/", rt.handleAgentByID)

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

// --- Handlers ---

func (rt *Router) handleIndex(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" {
		http.NotFound(w, r)
		return
	}
	if strings.HasPrefix(r.URL.Path, "/api/") {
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
	states := rt.manager.GetAllStates()
	rt.sendJSON(w, states)
}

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

func (rt *Router) handleCLITools(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case "GET":
		tools, err := config.GetCliTools()
		if err != nil {
			rt.sendError(w, 500, err.Error())
			return
		}
		rt.sendJSON(w, map[string]any{"items": tools})
	default:
		http.Error(w, "method not allowed", 405)
	}
}

func (rt *Router) handleCLIInstallStatus(w http.ResponseWriter, r *http.Request) {
	status := provider.AllToolsStatus()
	rt.sendJSON(w, status)
}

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

func (rt *Router) handleSkills(w http.ResponseWriter, r *http.Request) {
	// Discover skills from search roots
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

func (rt *Router) handleGitProjects(w http.ResponseWriter, r *http.Request) {
	rt.sendJSON(w, map[string]any{"ok": true, "projects": []any{}})
}

func (rt *Router) handleRuntimeInspector(w http.ResponseWriter, r *http.Request) {
	rt.sendJSON(w, rt.manager.GetRuntimeInspector())
}

func (rt *Router) handlePrompts(w http.ResponseWriter, r *http.Request) {
	promptDirs := []string{
		filepath.Join(rt.projectRoot, "engine", "prompts"),
		filepath.Join(rt.projectRoot, "reference"),
	}
	var items []map[string]any
	for _, dir := range promptDirs {
		entries, err := os.ReadDir(dir)
		if err != nil {
			continue
		}
		for _, e := range entries {
			if e.IsDir() || filepath.Ext(e.Name()) != ".md" {
				continue
			}
			content, _ := os.ReadFile(filepath.Join(dir, e.Name()))
			items = append(items, map[string]any{
				"name":    e.Name(),
				"path":    filepath.Join(dir, e.Name()),
				"content": string(content),
			})
		}
	}
	rt.sendJSON(w, map[string]any{"items": items})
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
			dbPath := rt.manager.GetAgentDBPath(agentID)
			rt.sendJSON(w, map[string]any{"items": []any{}, "agent_id": agentID, "db_found": dbPath != ""})
		case "duplicate":
			newID := r.URL.Query().Get("new_id")
			result, err := rt.controlPlane.DuplicateAgent(agentID, newID)
			if err != nil {
				rt.sendError(w, 400, err.Error())
				return
			}
			rt.manager.ReloadConfig()
			rt.sendJSON(w, result)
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
