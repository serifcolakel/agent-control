package office

import (
	"database/sql"
	"log/slog"
	"math"
	"os"
	"regexp"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

// AgentState represents the computed state of an agent for the dashboard.
type AgentState struct {
	Status   string   `json:"status"`
	Room     string   `json:"room"`
	Task     string   `json:"task"`
	TaskID   *string  `json:"task_id"`
	History  []string `json:"history"`
	Logs     []string `json:"logs"`
}

func defaultState() AgentState {
	return AgentState{
		Status:  "Standby",
		Room:    "Home",
		Task:    "Awaiting next directive",
		History: []string{},
		Logs:    []string{},
	}
}

// ParseDBState reads agent state from its SQLite state.db.
func ParseDBState(dbPath string, agentID string, isActive bool, rooms map[string]string) AgentState {
	state := defaultState()
	if dbPath == "" {
		_, err := os.Stat(dbPath)
		if err != nil {
			if !isActive {
				state.Status = "Offline"
				state.Room = "Lobby"
				state.Task = "Node inactive"
			}
			return state
		}
	}

	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		slog.Warn("parseDBState: failed to open db", "agent", agentID, "error", err)
		return state
	}
	defer db.Close()

	rows, err := db.Query(`
		SELECT event_type, task_identifier, task_title, created_at
		FROM agent_events
		WHERE agent_id = ?
		ORDER BY id DESC LIMIT 1`, agentID)
	if err != nil {
		return state
	}
	defer rows.Close()

	ev := scanEvent(rows)
	_ = ev

	// Recent runs
	recentRows, err := db.Query(`
		SELECT task_identifier, status, summary, finished_at
		FROM runs
		WHERE agent_id = ?
		ORDER BY id DESC LIMIT 10`, agentID)
	if err == nil {
		defer recentRows.Close()
		for recentRows.Next() {
			var tident, status, summary, finishedAt string
			if err := recentRows.Scan(&tident, &status, &summary, &finishedAt); err == nil {
				if status == "completed" || status == "success" {
					state.History = append(state.History, tident)
				}
				state.Logs = append(state.Logs, tident+" "+status+": "+summary)
			}
		}
	}

	// Events
	eventRows, err := db.Query(`
		SELECT event_type, task_identifier, task_title, created_at
		FROM agent_events
		WHERE agent_id = ?
		ORDER BY id DESC LIMIT 20`, agentID)
	if err == nil {
		defer eventRows.Close()
		for eventRows.Next() {
			var etype, tident, ttitle, createdAt string
			if err := eventRows.Scan(&etype, &tident, &ttitle, &createdAt); err == nil {
				entry := "[" + etype + "] " + tident
				if ttitle != "" {
					entry += " " + ttitle
				}
				state.Logs = append([]string{entry}, state.Logs...)
			}
		}
		// Trim to 40
		if len(state.Logs) > 40 {
			state.Logs = state.Logs[:40]
		}
	}

	// Get latest event
	var evType, evTident, evTtitle, evCreatedAt string
	err = db.QueryRow(`
		SELECT event_type, task_identifier, task_title, created_at
		FROM agent_events
		WHERE agent_id = ?
		ORDER BY id DESC LIMIT 1`, agentID).Scan(&evType, &evTident, &evTtitle, &evCreatedAt)
	if err != nil {
		if !isActive {
			state.Status = "Offline"
			state.Room = "Lobby"
			state.Task = "Node inactive"
		}
		return state
	}

	taskText := evTtitle
	if taskText == "" && evTident != "" {
		taskText = "Task " + evTident
	}
	if taskText == "" {
		taskText = "Awaiting next directive"
	}

	var lastAgeSec float64
	if t, err := time.Parse(time.RFC3339, evCreatedAt); err == nil {
		lastAgeSec = time.Since(t).Seconds()
	}

	switch evType {
	case "task_start":
		state.Status = "Working"
		state.Room = getRoom(rooms, "working", "Office")
		state.TaskID = strPtr(evTident)
		state.Task = taskText
	case "task_done":
		state.Status = "Idle"
		state.Room = getRoom(rooms, "idle", "Lobby")
		state.TaskID = nil
		state.Task = "Awaiting next directive"
	case "task_blocked":
		state.Status = "Blocked"
		state.Room = getRoom(rooms, "waiting", "Queue")
		state.TaskID = strPtr(evTident)
		state.Task = taskText
	case "task_failed":
		state.Status = "Error"
		state.Room = getRoom(rooms, "waiting", "Queue")
		state.TaskID = strPtr(evTident)
		state.Task = taskText
	case "idle", "cycle_start":
		state.Status = "Idle"
		state.Room = getRoom(rooms, "idle", "Lobby")
		state.TaskID = nil
		state.Task = "Awaiting next directive"
	default:
		state.Status = "Standby"
		state.Room = "Home"
		state.TaskID = strPtr(evTident)
		state.Task = taskText
	}

	if lastAgeSec < 180 && (state.Status == "Standby" || state.Status == "Idle") {
		state.Status = "Ready"
		state.Room = getRoom(rooms, "idle", "Lobby")
	}

	if !isActive && state.Status != "Working" && state.Status != "Executing" && state.Status != "Ready" {
		state.Status = "Offline"
		state.Room = "Lobby"
		state.Task = "Node inactive"
	}

	return state
}

// ParseLog extracts agent state from log file content (fallback when DB has no event).
func ParseLog(content string, isActive bool, rooms map[string]string) AgentState {
	state := defaultState()
	if !isActive {
		state.Status = "Offline"
		state.Room = "Lobby"
		state.Task = "Node inactive"
		return state
	}
	if content == "" {
		return state
	}

	lines := strings.Split(content, "\n")
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed != "" {
			state.Logs = append(state.Logs, trimmed)
		}
	}
	if len(state.Logs) > 40 {
		state.Logs = state.Logs[len(state.Logs)-40:]
	}

	completedRe := regexp.MustCompile(`Task ([\w.-]+) completed with status=(?:completed|success)`)
	matches := completedRe.FindAllStringSubmatch(content, -1)
	for _, m := range matches {
		if len(m) > 1 {
			state.History = append(state.History, m[1])
		}
	}
	completedRe2 := regexp.MustCompile(`Task ([\w.-]+)\s+→\s+status=(?:completed|success)`)
	matches2 := completedRe2.FindAllStringSubmatch(content, -1)
	for _, m := range matches2 {
		if len(m) > 1 {
			state.History = append(state.History, m[1])
		}
	}
	if len(state.History) > 10 {
		state.History = state.History[len(state.History)-10:]
	}

	// Find processing match
	processingPats := []*regexp.Regexp{
		regexp.MustCompile(`\[[^\]]+\]\s+Processing\s+([\w.-]+)\s+\((.*?)\)`),
		regexp.MustCompile(`Processing task\s+([\w.-]+)\s+\((.*?)\)`),
		regexp.MustCompile(`Processing\s+([\w.-]+)\s+\((.*?)\)`),
	}
	cliPat := regexp.MustCompile(`CLI provider command started for\s+([\w.-]+)`)

	doneIdx := max(
		strings.LastIndex(content, "completed with status"),
		strings.LastIndex(content, "→ status="),
	)

	var processingMatch []string
	var processingIdx int = -1
	for _, pat := range processingPats {
		if m := pat.FindAllStringSubmatch(content, -1); len(m) > 0 {
			last := m[len(m)-1]
			processingMatch = last
			processingIdx = strings.LastIndex(content, last[0])
			break
		}
	}

	cliMatches := cliPat.FindAllStringSubmatch(content, -1)
	var cliMatch []string
	var cliIdx int = -1
	if len(cliMatches) > 0 {
		cliMatch = cliMatches[len(cliMatches)-1]
		cliIdx = strings.LastIndex(content, cliMatch[0])
	}

	if processingMatch != nil && processingIdx > doneIdx {
		tid := processingMatch[1]
		tdesc := processingMatch[2]
		state.Status = "Working"
		state.Room = getRoom(rooms, "working", "Office")
		state.TaskID = strPtr(tid)
		state.Task = tdesc
		if cliMatch != nil && cliIdx > processingIdx {
			state.Status = "Executing"
			state.Room = "Codex / Node"
		}
		return state
	}

	if cliMatch != nil && cliIdx > doneIdx {
		tid := cliMatch[1]
		state.Status = "Executing"
		state.Room = "Codex / Node"
		state.TaskID = strPtr(tid)
		state.Task = "Task " + tid
		return state
	}

	return state
}

func getRoom(rooms map[string]string, key, fallback string) string {
	if rooms == nil {
		return fallback
	}
	if v, ok := rooms[key]; ok && v != "" {
		return v
	}
	return fallback
}

func strPtr(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func scanEvent(rows *sql.Rows) bool {
	return rows.Next()
}

// max returns the larger of two ints.
func max(a, b int) int {
	if a > b {
		return a
	}
	return b
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func floor(f float64) float64 {
	return math.Floor(f)
}
