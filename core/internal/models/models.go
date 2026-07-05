package models

import "time"

// Task represents a work item from a task source (GitHub Issues, Linear, etc.).
type Task struct {
	ID          string         `json:"id"`
	Identifier  string         `json:"identifier"`
	Title       string         `json:"title"`
	Description string         `json:"description"`
	Priority    int            `json:"priority"`
	StateName   string         `json:"state_name"`
	URL         string         `json:"url"`
	Labels      []string       `json:"labels"`
	Metadata    map[string]any `json:"metadata"`
}

// ProviderResult holds the outcome of a provider (CLI agent) execution.
type ProviderResult struct {
	Status    string         `json:"status"`    // success, failure, error, timeout
	Summary   string         `json:"summary"`
	RawOutput string         `json:"raw_output"`
	RunMeta   map[string]any `json:"run_meta"`
	Payload   map[string]any `json:"payload"`
}

// MemoryContext provides task-scoped context for agent memory lookups.
type MemoryContext struct {
	TaskID         string           `json:"task_id"`
	RecentEvents   []map[string]any `json:"recent_events"`
	RecentHandoffs []map[string]any `json:"recent_handoffs"`
}

// Event represents a lifecycle event recorded for an agent.
type Event struct {
	AgentID        string         `json:"agent_id"`
	EventType      string         `json:"event_type"`
	TaskIdentifier *string        `json:"task_identifier,omitempty"`
	TaskTitle      *string        `json:"task_title,omitempty"`
	Payload        map[string]any `json:"payload,omitempty"`
	CreatedAt      string         `json:"created_at"`
}

// NewEvent creates an Event with the current UTC timestamp.
func NewEvent(agentID, eventType string) Event {
	return Event{
		AgentID:   agentID,
		EventType: eventType,
		CreatedAt: time.Now().UTC().Format(time.RFC3339),
	}
}

// HookTrigger constants.
const (
	HookTriggerPre   = "pre"
	HookTriggerPost  = "post"
	HookTriggerError = "error"
	HookTriggerWatch = "watch"
)

// HookType constants.
const (
	HookTypeCommand = "command"
	HookTypeWebhook = "webhook"
)

// Hook is a lifecycle hook attached to an agent. It runs before, after,
// concurrently with, or on failure of a provider execution cycle.
type Hook struct {
	ID          string `json:"id"`
	AgentID     string `json:"agent_id"`
	Trigger     string `json:"trigger"`     // pre, post, error, watch
	HookType    string `json:"hook_type"`   // command, webhook
	Command     string `json:"command"`
	URL         string `json:"url"`
	HeadersJSON string `json:"headers_json"`
	Timeout     int    `json:"timeout"`
	Enabled     bool   `json:"enabled"`
	AbortOnFail bool   `json:"abort_on_fail"`
	CreatedAt   string `json:"created_at"`
	UpdatedAt   string `json:"updated_at"`
}

// HookResult holds the outcome of a single hook execution.
type HookResult struct {
	Success bool   `json:"success"`
	Output  string `json:"output"`
	Error   string `json:"error"`
}
