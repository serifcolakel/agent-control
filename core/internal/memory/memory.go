package memory

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"sync"
	"time"

	_ "modernc.org/sqlite"

	"github.com/serifcolakel/agent-control/core/internal/models"
)

// MemoryStore provides SQLite-backed agent memory: runs, handoffs, cooldowns,
// a key-value store, and lifecycle agent_events.
type MemoryStore struct {
	dbPath string
	mu     sync.Mutex
	db     *sql.DB
}

// NewMemoryStore opens (or creates) the SQLite database at dbPath and runs
// the migration to ensure all tables exist.
func NewMemoryStore(dbPath string) (*MemoryStore, error) {
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("open memory db %s: %w", dbPath, err)
	}
	db.SetMaxOpenConns(1) // SQLite doesn't support concurrent writes

	if _, err := db.Exec("PRAGMA journal_mode=WAL"); err != nil {
		return nil, fmt.Errorf("enable WAL: %w", err)
	}

	ms := &MemoryStore{dbPath: dbPath, db: db}
	if err := ms.migrate(); err != nil {
		return nil, fmt.Errorf("migrate memory db: %w", err)
	}
	return ms, nil
}

// ---------------------------------------------------------------------------
// schema migration
// ---------------------------------------------------------------------------

func (ms *MemoryStore) migrate() error {
	statements := []string{
		`CREATE TABLE IF NOT EXISTS runs (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			agent_id TEXT NOT NULL DEFAULT 'unknown',
			task_id TEXT NOT NULL,
			task_identifier TEXT NOT NULL,
			provider TEXT NOT NULL,
			status TEXT NOT NULL,
			summary TEXT NOT NULL,
			error_text TEXT,
			started_at TEXT NOT NULL,
			finished_at TEXT NOT NULL
		)`,
		`CREATE TABLE IF NOT EXISTS handoffs (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			task_id TEXT NOT NULL,
			payload_json TEXT NOT NULL,
			created_at TEXT NOT NULL
		)`,
		`CREATE TABLE IF NOT EXISTS cooldowns (
			task_id TEXT PRIMARY KEY,
			retry_after TEXT NOT NULL,
			reason TEXT NOT NULL
		)`,
		`CREATE TABLE IF NOT EXISTS kv_store (
			key TEXT PRIMARY KEY,
			value TEXT NOT NULL
		)`,
		`CREATE TABLE IF NOT EXISTS agent_events (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			agent_id TEXT NOT NULL,
			event_type TEXT NOT NULL,
			task_identifier TEXT,
			task_title TEXT,
			payload_json TEXT,
			created_at TEXT NOT NULL
		)`,
	}
	for _, s := range statements {
		if _, err := ms.db.Exec(s); err != nil {
			return err
		}
	}
	if err := ms.addColumnIfMissing("runs", "session_id", "TEXT"); err != nil {
		return err
	}
	if err := ms.addColumnIfMissing("runs", "run_meta", "TEXT"); err != nil {
		return err
	}
	return ms.addColumnIfMissing("agent_events", "payload_json", "TEXT")
}

func (ms *MemoryStore) addColumnIfMissing(table, column, definition string) error {
	rows, err := ms.db.Query(fmt.Sprintf("PRAGMA table_info(%s)", table))
	if err != nil {
		return err
	}
	defer rows.Close()

	for rows.Next() {
		var cid int
		var name, ctype string
		var notnull int
		var dflt sql.NullString
		var pk int
		if err := rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk); err != nil {
			continue
		}
		if name == column {
			return nil // already exists
		}
	}
	_, err = ms.db.Exec(fmt.Sprintf("ALTER TABLE %s ADD COLUMN %s %s", table, column, definition))
	return err
}

// Close shuts down the database connection.
func (ms *MemoryStore) Close() error {
	ms.mu.Lock()
	defer ms.mu.Unlock()
	return ms.db.Close()
}

// ---------------------------------------------------------------------------
// context
// ---------------------------------------------------------------------------

// BuildContext assembles a MemoryContext for the given task, populating
// recent events and handoffs from the database.
func (ms *MemoryStore) BuildContext(task models.Task) (*models.MemoryContext, error) {
	ms.mu.Lock()
	defer ms.mu.Unlock()

	ctx := &models.MemoryContext{
		TaskID:         task.ID,
		RecentEvents:   make([]map[string]any, 0),
		RecentHandoffs: make([]map[string]any, 0),
	}

	// recent events
	eventRows, err := ms.db.Query(
		`SELECT event_type, task_identifier, payload_json, created_at
		 FROM agent_events WHERE task_identifier = ?
		 ORDER BY id DESC LIMIT 20`, task.Identifier)
	if err != nil {
		return nil, err
	}
	defer eventRows.Close()

	for eventRows.Next() {
		var etype, tident, createdAt string
		var payloadJSON sql.NullString
		if err := eventRows.Scan(&etype, &tident, &payloadJSON, &createdAt); err != nil {
			continue
		}
		ev := map[string]any{
			"type":       etype,
			"task":       tident,
			"created_at": createdAt,
		}
		if payloadJSON.Valid && payloadJSON.String != "" {
			var p any
			if json.Unmarshal([]byte(payloadJSON.String), &p) == nil {
				ev["payload"] = p
			}
		}
		ctx.RecentEvents = append(ctx.RecentEvents, ev)
	}

	// recent handoffs
	hoRows, err := ms.db.Query(
		`SELECT payload_json, created_at
		 FROM handoffs WHERE task_id = ?
		 ORDER BY id DESC LIMIT 5`, task.ID)
	if err != nil {
		return nil, err
	}
	defer hoRows.Close()

	for hoRows.Next() {
		var payloadJSON, createdAt string
		if err := hoRows.Scan(&payloadJSON, &createdAt); err != nil {
			continue
		}
		ho := map[string]any{"created_at": createdAt}
		var p any
		if json.Unmarshal([]byte(payloadJSON), &p) == nil {
			ho["payload"] = p
		}
		ctx.RecentHandoffs = append(ctx.RecentHandoffs, ho)
	}

	return ctx, nil
}

// ---------------------------------------------------------------------------
// runs
// ---------------------------------------------------------------------------

// SaveRun records a provider execution run.
func (ms *MemoryStore) SaveRun(agentID string, task models.Task, provider string, startedAt, finishedAt time.Time, result models.ProviderResult, errorText string) error {
	ms.mu.Lock()
	defer ms.mu.Unlock()

	var sessionID string
	if result.RunMeta != nil {
		if sid, ok := result.RunMeta["session_id"].(string); ok {
			sessionID = sid
		}
	}
	var runMetaJSON string
	if result.RunMeta != nil {
		if data, err := json.Marshal(result.RunMeta); err == nil {
			runMetaJSON = string(data)
		}
	}

	_, err := ms.db.Exec(
		`INSERT INTO runs(agent_id, task_id, task_identifier, provider, status, summary, error_text, started_at, finished_at, session_id, run_meta)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		agentID, task.ID, task.Identifier, provider, result.Status, result.Summary, errorText,
		startedAt.UTC().Format(time.RFC3339), finishedAt.UTC().Format(time.RFC3339),
		sessionID, runMetaJSON,
	)
	if err != nil {
		return err
	}

	// Keep only the latest 1000 runs
	_, err = ms.db.Exec(
		`DELETE FROM runs WHERE id NOT IN (SELECT id FROM runs ORDER BY id DESC LIMIT 1000)`)
	return err
}

// SaveHandoff records a handoff from the current task to the next provider cycle.
func (ms *MemoryStore) SaveHandoff(task models.Task, result models.ProviderResult) error {
	payload := map[string]any{
		"status":     result.Status,
		"summary":    result.Summary,
		"raw_output": result.RawOutput,
		"run_meta":   result.RunMeta,
		"payload":    result.Payload,
	}
	data, _ := json.Marshal(payload)

	ms.mu.Lock()
	defer ms.mu.Unlock()

	_, err := ms.db.Exec(
		`INSERT INTO handoffs(task_id, payload_json, created_at) VALUES (?, ?, ?)`,
		task.ID, string(data), time.Now().UTC().Format(time.RFC3339))
	return err
}

// ---------------------------------------------------------------------------
// cooldowns
// ---------------------------------------------------------------------------

// SetCooldown marks a task as cooling down for the given number of minutes.
func (ms *MemoryStore) SetCooldown(taskID string, minutes int, reason string) error {
	retryAfter := time.Now().UTC().Add(time.Duration(minutes) * time.Minute)

	ms.mu.Lock()
	defer ms.mu.Unlock()

	_, err := ms.db.Exec(
		`INSERT INTO cooldowns(task_id, retry_after, reason) VALUES (?, ?, ?)
		 ON CONFLICT(task_id) DO UPDATE SET retry_after=excluded.retry_after, reason=excluded.reason`,
		taskID, retryAfter.Format(time.RFC3339), reason)
	return err
}

// ClearCooldown removes a cooldown entry for the given task.
func (ms *MemoryStore) ClearCooldown(taskID string) error {
	ms.mu.Lock()
	defer ms.mu.Unlock()

	_, err := ms.db.Exec("DELETE FROM cooldowns WHERE task_id = ?", taskID)
	return err
}

// IsInCooldown returns true if the task is still within its cooldown window.
func (ms *MemoryStore) IsInCooldown(taskID string) (bool, error) {
	ms.mu.Lock()
	defer ms.mu.Unlock()

	var retryAfter string
	err := ms.db.QueryRow("SELECT retry_after FROM cooldowns WHERE task_id = ?", taskID).Scan(&retryAfter)
	if err == sql.ErrNoRows {
		return false, nil
	}
	if err != nil {
		return false, err
	}

	t, err := time.Parse(time.RFC3339, retryAfter)
	if err != nil {
		return false, nil
	}
	return t.After(time.Now().UTC()), nil
}

// ---------------------------------------------------------------------------
// kv store
// ---------------------------------------------------------------------------

// GetKV retrieves a value from the key-value store.
func (ms *MemoryStore) GetKV(key, defaultVal string) (string, error) {
	ms.mu.Lock()
	defer ms.mu.Unlock()

	var value string
	err := ms.db.QueryRow("SELECT value FROM kv_store WHERE key = ?", key).Scan(&value)
	if err == sql.ErrNoRows {
		return defaultVal, nil
	}
	if err != nil {
		return defaultVal, err
	}
	return value, nil
}

// SetKV writes a key-value pair (upsert).
func (ms *MemoryStore) SetKV(key, value string) error {
	ms.mu.Lock()
	defer ms.mu.Unlock()

	_, err := ms.db.Exec(
		`INSERT INTO kv_store(key, value) VALUES (?, ?)
		 ON CONFLICT(key) DO UPDATE SET value=excluded.value`,
		key, value)
	return err
}

// ---------------------------------------------------------------------------
// agent events
// ---------------------------------------------------------------------------

// RecordEvent inserts a lifecycle event for an agent and trims old rows.
func (ms *MemoryStore) RecordEvent(agentID, eventType, taskIdentifier, taskTitle string, payload map[string]any) error {
	ms.mu.Lock()
	defer ms.mu.Unlock()

	var payloadJSON any
	if payload != nil {
		data, _ := json.Marshal(payload)
		payloadJSON = string(data)
	}

	_, err := ms.db.Exec(
		`INSERT INTO agent_events(agent_id, event_type, task_identifier, task_title, payload_json, created_at)
		 VALUES (?, ?, ?, ?, ?, ?)`,
		agentID, eventType, taskIdentifier, taskTitle, payloadJSON,
		time.Now().UTC().Format(time.RFC3339))
	if err != nil {
		return err
	}

	// Keep only the latest 2000 events per agent
	_, err = ms.db.Exec(
		`DELETE FROM agent_events
		 WHERE agent_id = ? AND id NOT IN (
			SELECT id FROM agent_events WHERE agent_id = ? ORDER BY id DESC LIMIT 2000
		 )`, agentID, agentID)
	return err
}

// GetAgentLatestEvent returns the most recent event for the given agent.
func (ms *MemoryStore) GetAgentLatestEvent(agentID string) (map[string]any, error) {
	ms.mu.Lock()
	defer ms.mu.Unlock()

	row := ms.db.QueryRow(
		`SELECT event_type, task_identifier, task_title, created_at
		 FROM agent_events WHERE agent_id = ?
		 ORDER BY id DESC LIMIT 1`, agentID)

	var etype, createdAt string
	var tident, ttitle sql.NullString
	if err := row.Scan(&etype, &tident, &ttitle, &createdAt); err == sql.ErrNoRows {
		return nil, nil
	} else if err != nil {
		return nil, err
	}

	m := map[string]any{
		"event_type": etype,
		"created_at": createdAt,
	}
	if tident.Valid {
		m["task_identifier"] = tident.String
	}
	if ttitle.Valid {
		m["task_title"] = ttitle.String
	}
	return m, nil
}

// GetRecentRuns returns the most recent runs across all agents.
func (ms *MemoryStore) GetRecentRuns(limit int) ([]map[string]string, error) {
	if limit <= 0 {
		limit = 50
	}
	ms.mu.Lock()
	defer ms.mu.Unlock()

	rows, err := ms.db.Query(
		`SELECT agent_id, task_identifier, provider, status, summary, started_at, finished_at, COALESCE(session_id, ''), COALESCE(run_meta, '')
		 FROM runs ORDER BY id DESC LIMIT ?`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []map[string]string
	for rows.Next() {
		var agentID, tident, provider, status, summary, startedAt, finishedAt, sessionID, runMeta string
		if err := rows.Scan(&agentID, &tident, &provider, &status, &summary, &startedAt, &finishedAt, &sessionID, &runMeta); err != nil {
			continue
		}
		out = append(out, map[string]string{
			"agent_id":        agentID,
			"task_identifier": tident,
			"provider":        provider,
			"status":          status,
			"summary":         summary,
			"started_at":      startedAt,
			"finished_at":     finishedAt,
			"session_id":      sessionID,
			"run_meta":        runMeta,
		})
	}
	return out, nil
}

// GetMetrics returns aggregate run statistics.
func (ms *MemoryStore) GetMetrics() (map[string]any, error) {
	ms.mu.Lock()
	defer ms.mu.Unlock()

	var total, successCount, failedCount int
	var avgDuration sql.NullFloat64

	err := ms.db.QueryRow(`
		SELECT
			COUNT(*) as total,
			COALESCE(SUM(CASE WHEN status IN ('success', 'completed') THEN 1 ELSE 0 END), 0) as success_count,
			COALESCE(SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END), 0) as failed_count,
			AVG(
				(julianday(finished_at) - julianday(started_at)) * 86400
			) as avg_duration_seconds
		FROM runs
	`).Scan(&total, &successCount, &failedCount, &avgDuration)
	if err != nil {
		return nil, err
	}

	m := map[string]any{
		"total":         total,
		"success_count": successCount,
		"failed_count":  failedCount,
	}
	if avgDuration.Valid {
		m["avg_duration_seconds"] = avgDuration.Float64
	}
	return m, nil
}
