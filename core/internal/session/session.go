package session

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// SessionFile represents a single agent's session state on disk.
type SessionFile struct {
	SessionID  string         `json:"sessionId"`
	AgentID    string         `json:"agentId"`
	PID        int            `json:"pid"`
	TaskID     string         `json:"taskId"`
	TaskTitle  string         `json:"taskTitle"`
	Branch     string         `json:"branch"`
	Provider   string         `json:"provider"`
	Model      string         `json:"model"`
	StartedAt  float64        `json:"startedAt"`
	UpdatedAt  float64        `json:"updatedAt"`
	Status     string         `json:"status"`      // idle | running | cooldown | error
	CycleCount int            `json:"cycleCount"`
	Extra      map[string]any `json:"extra,omitempty"`
}

// SessionManager provides atomic per-agent session files (acts as lock + live state).
type SessionManager struct {
	agentID    string
	sessionsDir string
	path       string
	fd         *os.File
	session    *SessionFile
	mu         sync.Mutex
}

func NewSessionManager(agentID, sessionsDir string) *SessionManager {
	if sessionsDir == "" {
		sessionsDir = "data/sessions"
	}
	return &SessionManager{
		agentID:     agentID,
		sessionsDir: sessionsDir,
		path:        filepath.Join(sessionsDir, agentID+".json"),
	}
}

// Acquire creates the session file atomically (acts as a lock).
func (sm *SessionManager) Acquire(taskID, taskTitle, branch, provider, model string) bool {
	sm.mu.Lock()
	defer sm.mu.Unlock()

	if err := os.MkdirAll(sm.sessionsDir, 0755); err != nil {
		return false
	}

	fd, err := os.OpenFile(sm.path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0644)
	if err != nil {
		return false
	}
	sm.fd = fd

	now := time.Now()
	sm.session = &SessionFile{
		SessionID: fmt.Sprintf("%d", now.UnixNano()),
		AgentID:   sm.agentID,
		PID:       os.Getpid(),
		TaskID:    taskID,
		TaskTitle: taskTitle,
		Branch:    branch,
		Provider:  provider,
		Model:     model,
		StartedAt: float64(now.UnixMilli()) / 1000,
		UpdatedAt: float64(now.UnixMilli()) / 1000,
		Status:    "running",
		Extra:     map[string]any{},
	}
	return sm.write() == nil
}

// Update modifies fields on the current session.
func (sm *SessionManager) Update(updates map[string]any) {
	sm.mu.Lock()
	defer sm.mu.Unlock()

	if sm.session == nil {
		return
	}
	for k, v := range updates {
		switch k {
		case "status":
			if s, ok := v.(string); ok {
				sm.session.Status = s
			}
		case "taskId":
			if s, ok := v.(string); ok {
				sm.session.TaskID = s
			}
		case "taskTitle":
			if s, ok := v.(string); ok {
				sm.session.TaskTitle = s
			}
		case "cycleCount":
			if n, ok := v.(int); ok {
				sm.session.CycleCount = n
			}
		case "branch":
			if s, ok := v.(string); ok {
				sm.session.Branch = s
			}
		}
	}
	sm.session.UpdatedAt = float64(time.Now().UnixMilli()) / 1000
	sm.write()
}

// IncrementCycle increments the cycle counter.
func (sm *SessionManager) IncrementCycle() {
	sm.mu.Lock()
	defer sm.mu.Unlock()
	if sm.session != nil {
		sm.session.CycleCount++
		sm.session.UpdatedAt = float64(time.Now().UnixMilli()) / 1000
		sm.write()
	}
}

// Release closes and removes the session file.
func (sm *SessionManager) Release() {
	sm.mu.Lock()
	defer sm.mu.Unlock()

	if sm.fd != nil {
		sm.fd.Close()
		sm.fd = nil
	}
	os.Remove(sm.path)
	sm.session = nil
}

// ReadSession reads a session file without acquiring a lock.
func ReadSession(agentID, sessionsDir string) *SessionFile {
	if sessionsDir == "" {
		sessionsDir = "data/sessions"
	}
	path := filepath.Join(sessionsDir, agentID+".json")
	data, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var s SessionFile
	if err := json.Unmarshal(data, &s); err != nil {
		return nil
	}
	return &s
}

// ListSessions returns all session files in the directory.
func ListSessions(sessionsDir string) []SessionFile {
	if sessionsDir == "" {
		sessionsDir = "data/sessions"
	}
	entries, err := os.ReadDir(sessionsDir)
	if err != nil {
		return nil
	}
	var sessions []SessionFile
	for _, e := range entries {
		if e.IsDir() || filepath.Ext(e.Name()) != ".json" {
			continue
		}
		data, err := os.ReadFile(filepath.Join(sessionsDir, e.Name()))
		if err != nil {
			continue
		}
		var s SessionFile
		if err := json.Unmarshal(data, &s); err == nil {
			sessions = append(sessions, s)
		}
	}
	return sessions
}

func (sm *SessionManager) write() error {
	if sm.session == nil || sm.fd == nil {
		return nil
	}
	data, err := json.MarshalIndent(sm.session, "", "  ")
	if err != nil {
		return err
	}
	sm.fd.Seek(0, 0)
	sm.fd.Truncate(0)
	_, err = sm.fd.Write(data)
	return err
}
