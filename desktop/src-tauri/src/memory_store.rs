use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

use super::agent_runner::{now_utc, ProviderResult};
use crate::task_clients::TaskRecord;

pub struct MemoryStore {
    conn: Mutex<Connection>,
}

#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentEvent {
    pub event_type: String,
    pub task_identifier: Option<String>,
    pub task_title: Option<String>,
    pub created_at: String,
}

#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunRecord {
    pub agent_id: String,
    pub task_id: String,
    pub task_identifier: String,
    pub provider: String,
    pub status: String,
    pub summary: String,
    pub error_text: Option<String>,
    pub started_at: String,
    pub finished_at: String,
}

impl MemoryStore {
    pub fn new(db_path: &Path) -> anyhow::Result<Self> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)?;
        }

        let conn = Connection::open(db_path)?;
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS runs (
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
            );

            CREATE TABLE IF NOT EXISTS handoffs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                task_id TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS cooldowns (
                task_id TEXT PRIMARY KEY,
                retry_after TEXT NOT NULL,
                reason TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS kv_store (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS agent_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                agent_id TEXT NOT NULL,
                event_type TEXT NOT NULL,
                task_identifier TEXT,
                task_title TEXT,
                payload_json TEXT,
                created_at TEXT NOT NULL
            );
            ",
        )?;

        let has_agent_id = conn
            .query_row(
                "SELECT COUNT(*) FROM pragma_table_info('runs') WHERE name='agent_id'",
                [],
                |row| row.get::<_, i64>(0),
            )
            .unwrap_or(0)
            > 0;
        if !has_agent_id {
            let _ = conn.execute(
                "ALTER TABLE runs ADD COLUMN agent_id TEXT NOT NULL DEFAULT 'unknown'",
                [],
            );
        }

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn record_event(
        &self,
        agent_id: &str,
        event_type: &str,
        task_identifier: Option<&str>,
        task_title: Option<&str>,
        payload: Option<&HashMap<String, String>>,
    ) -> anyhow::Result<()> {
        let conn = self.conn.lock().unwrap();
        let payload_json = payload
            .map(|p| serde_json::to_string(p).unwrap_or_default())
            .unwrap_or_default();
        conn.execute(
            "INSERT INTO agent_events(agent_id, event_type, task_identifier, task_title, payload_json, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![agent_id, event_type, task_identifier, task_title, payload_json, now_utc()],
        )?;
        Ok(())
    }

    #[allow(dead_code)]
    pub fn get_agent_latest_event(&self, agent_id: &str) -> anyhow::Result<Option<AgentEvent>> {
        let conn = self.conn.lock().unwrap();
        let row = conn
            .query_row(
                "SELECT event_type, task_identifier, task_title, created_at FROM agent_events WHERE agent_id = ?1 ORDER BY id DESC LIMIT 1",
                params![agent_id],
                |row| {
                    Ok(AgentEvent {
                        event_type: row.get(0)?,
                        task_identifier: row.get(1)?,
                        task_title: row.get(2)?,
                        created_at: row.get(3)?,
                    })
                },
            )
            .optional()?;
        Ok(row)
    }

    pub fn save_run(
        &self,
        agent_id: &str,
        task: &TaskRecord,
        provider: &str,
        result: &ProviderResult,
        started_at: &str,
        finished_at: &str,
        error_text: Option<&str>,
    ) -> anyhow::Result<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO runs(agent_id, task_id, task_identifier, provider, status, summary, error_text, started_at, finished_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                agent_id,
                task.id,
                task.identifier.clone().unwrap_or_default(),
                provider,
                result.status,
                result.summary,
                error_text,
                started_at,
                finished_at
            ],
        )?;
        Ok(())
    }

    pub fn save_handoff(&self, task: &TaskRecord, result: &ProviderResult) -> anyhow::Result<()> {
        let payload = serde_json::json!({
            "status": result.status,
            "summary": result.summary,
            "raw_output": result.raw_output,
            "run_meta": result.run_meta,
            "payload": result.payload,
        });
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO handoffs(task_id, payload_json, created_at) VALUES (?1, ?2, ?3)",
            params![task.id, payload.to_string(), now_utc()],
        )?;
        Ok(())
    }

    pub fn set_cooldown(&self, task_id: &str, minutes: u64, reason: &str) -> anyhow::Result<()> {
        let cooldown_ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs() + minutes * 60)
            .unwrap_or(0)
            .to_string();
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO cooldowns(task_id, retry_after, reason) VALUES (?1, ?2, ?3) ON CONFLICT(task_id) DO UPDATE SET retry_after=excluded.retry_after, reason=excluded.reason",
            params![task_id, cooldown_ts, reason],
        )?;
        Ok(())
    }

    pub fn clear_cooldown(&self, task_id: &str) -> anyhow::Result<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM cooldowns WHERE task_id = ?1", params![task_id])?;
        Ok(())
    }

    pub fn is_in_cooldown(&self, task_id: &str) -> anyhow::Result<bool> {
        let conn = self.conn.lock().unwrap();
        let row: Option<(String,)> = conn
            .query_row(
                "SELECT retry_after FROM cooldowns WHERE task_id = ?1",
                params![task_id],
                |row| Ok((row.get(0)?,)),
            )
            .optional()?;
        match row {
            Some((retry_after,)) => {
                if let (Ok(retry_ts), Ok(now_ts)) = (
                    retry_after.parse::<u64>(),
                    std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .map(|d| d.as_secs()),
                ) {
                    Ok(retry_ts > now_ts)
                } else {
                    Ok(false)
                }
            }
            None => Ok(false),
        }
    }

    #[allow(dead_code)]
    pub fn get_kv(&self, key: &str) -> anyhow::Result<Option<String>> {
        let conn = self.conn.lock().unwrap();
        let row: Option<(String,)> = conn
            .query_row(
                "SELECT value FROM kv_store WHERE key = ?1",
                params![key],
                |row| Ok((row.get(0)?,)),
            )
            .optional()?;
        Ok(row.map(|(v,)| v))
    }

    #[allow(dead_code)]
    pub fn set_kv(&self, key: &str, value: &str) -> anyhow::Result<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO kv_store(key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    #[allow(dead_code)]
    pub fn get_recent_runs(&self, limit: usize) -> anyhow::Result<Vec<RunRecord>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT agent_id, task_id, task_identifier, provider, status, summary, error_text, started_at, finished_at FROM runs ORDER BY id DESC LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit as i64], |row| {
            Ok(RunRecord {
                agent_id: row.get(0)?,
                task_id: row.get(1)?,
                task_identifier: row.get(2)?,
                provider: row.get(3)?,
                status: row.get(4)?,
                summary: row.get(5)?,
                error_text: row.get(6)?,
                started_at: row.get(7)?,
                finished_at: row.get(8)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn build_context(&self, task: &TaskRecord) -> Value {
        let conn = self.conn.lock().unwrap();
        let identifier = task.identifier.clone().unwrap_or_default();

        let events: Vec<Value> = {
            let mut stmt = match conn.prepare(
                "SELECT event_type, task_identifier, payload_json, created_at FROM agent_events WHERE task_identifier = ?1 ORDER BY id DESC LIMIT 20",
            ) {
                Ok(s) => s,
                Err(_) => return serde_json::json!({"task_id": task.id, "recent_events": [], "recent_handoffs": []}),
            };
            stmt.query_map(params![&identifier], |row| {
                let payload_str: Option<String> = row.get(2)?;
                let payload = payload_str
                    .and_then(|s| serde_json::from_str(&s).ok())
                    .unwrap_or(serde_json::Value::Null);
                Ok(serde_json::json!({
                    "type": row.get::<_, Option<String>>(0)?,
                    "task": row.get::<_, Option<String>>(1)?,
                    "payload": payload,
                    "created_at": row.get::<_, Option<String>>(3)?
                }))
            })
            .map(|rows| rows.filter_map(|r| r.ok()).collect())
            .unwrap_or_default()
        };

        let handoffs: Vec<Value> = {
            let mut stmt = match conn.prepare(
                "SELECT payload_json, created_at FROM handoffs WHERE task_id = ?1 ORDER BY id DESC LIMIT 5",
            ) {
                Ok(s) => s,
                Err(_) => return serde_json::json!({"task_id": task.id, "recent_events": events, "recent_handoffs": []}),
            };
            stmt.query_map(params![&task.id], |row| {
                let payload_str: Option<String> = row.get(0)?;
                let payload = payload_str
                    .and_then(|s| serde_json::from_str(&s).ok())
                    .unwrap_or(serde_json::Value::Null);
                Ok(serde_json::json!({
                    "created_at": row.get::<_, Option<String>>(1)?,
                    "payload": payload
                }))
            })
            .map(|rows| rows.filter_map(|r| r.ok()).collect())
            .unwrap_or_default()
        };

        serde_json::json!({
            "task_id": task.id,
            "recent_events": events,
            "recent_handoffs": handoffs
        })
    }
}
