use std::collections::HashMap;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::{anyhow, Context, Result};
use rusqlite::{params, Connection};
use serde::Serialize;
use serde_json::{json, Map, Value};
use tauri::{async_runtime::JoinHandle, AppHandle, Emitter, Manager, State};

use crate::control_plane::ControlPlaneStore;
use crate::dashboard::native_services;
use crate::AppState;

const STREAM_EVENT_NAME: &str = "agent-stream";
const BACKOFF_MS: [u64; 5] = [500, 1_000, 2_000, 4_000, 8_000];
const LOG_TAIL_BYTES: usize = 20_000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "lowercase")]
enum ConnectionState {
    Connecting,
    Connected,
    Disconnected,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind")]
enum StreamMessage {
    #[serde(rename = "status")]
    Status {
        connection: ConnectionState,
        #[serde(skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },
    #[serde(rename = "snapshot")]
    Snapshot { items: Vec<Value> },
}

fn empty_state() -> Value {
    json!({
        "status": "Standby",
        "room": "Home",
        "task": "Awaiting next directive",
        "task_id": null,
        "history": [],
        "logs": [],
    })
}

fn status_message(connection: ConnectionState, error: Option<String>) -> StreamMessage {
    StreamMessage::Status { connection, error }
}

fn snapshot_message(items: Vec<Value>) -> StreamMessage {
    StreamMessage::Snapshot { items }
}

fn project_root(app: &AppHandle) -> Result<PathBuf> {
    if let Ok(cwd) = std::env::current_dir() {
        let mut current = Some(cwd.as_path());
        while let Some(dir) = current {
            if dir.join("office.py").exists() || dir.join("desktop").join("package.json").exists() {
                return Ok(dir.to_path_buf());
            }
            current = dir.parent();
        }
    }

    app.path()
        .resource_dir()
        .map_err(|error| anyhow!(error.to_string()))
        .or_else(|_| Err(anyhow!("could not resolve project root")))
}

fn expand_path(project_root: &Path, raw: &str) -> PathBuf {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return project_root.to_path_buf();
    }

    if let Some(rest) = trimmed.strip_prefix("~/") {
        if let Ok(home) = std::env::var("HOME") {
            return Path::new(&home).join(rest);
        }
    } else if trimmed == "~" {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home);
        }
    }

    let path = Path::new(trimmed);
    if path.is_absolute() {
        path.to_path_buf()
    } else {
        project_root.join(path)
    }
}

fn resolve_existing_path(candidates: &[Option<PathBuf>]) -> Option<PathBuf> {
    for candidate in candidates {
        let Some(path) = candidate else {
            continue;
        };
        if path.exists() {
            return Some(path.clone());
        }
    }
    None
}

fn default_room<'a>(rooms: &'a Map<String, Value>, key: &str, fallback: &'a str) -> &'a str {
    rooms.get(key).and_then(Value::as_str).unwrap_or(fallback)
}

fn with_state_object_mut<F>(state: &mut Value, mut f: F)
where
    F: FnMut(&mut Map<String, Value>),
{
    if let Some(obj) = state.as_object_mut() {
        f(obj);
    }
}

fn set_state_field(state: &mut Value, key: &str, value: Value) {
    if let Some(obj) = state.as_object_mut() {
        obj.insert(key.to_string(), value);
    }
}

fn append_tail_logs(state: &mut Value, tail_lines: &[String]) {
    with_state_object_mut(state, |obj| {
        let existing = obj
            .get("logs")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let mut logs = tail_lines
            .iter()
            .cloned()
            .map(Value::String)
            .collect::<Vec<_>>();
        logs.extend(existing);
        logs.truncate(40);
        obj.insert("logs".to_string(), Value::Array(logs));
    });
}

fn push_completed_history(history: &mut Vec<String>, task_identifier: Option<&str>) {
    let Some(task_identifier) = task_identifier.map(str::trim).filter(|value| !value.is_empty()) else {
        return;
    };
    if !history.iter().any(|entry| entry == task_identifier) {
        history.push(task_identifier.to_string());
    }
}

fn parse_completed_task_id(line: &str) -> Option<String> {
    if let Some(rest) = line.split_once("Task ") {
        let candidate = rest.1.split_whitespace().next().unwrap_or("").trim();
        if !candidate.is_empty()
            && (
                line.contains("completed with status=completed")
                    || line.contains("completed with status=success")
                    || line.contains("→ status=completed")
                    || line.contains("→ status=success")
            )
        {
            return Some(candidate.to_string());
        }
    }
    None
}

fn parse_processing_marker(line: &str) -> Option<(String, String)> {
    let idx = line.rfind("Processing ")? + "Processing ".len();
    let tail = line[idx..].trim();
    let open_idx = tail.find('(')?;
    let task_id = tail[..open_idx].trim().trim_start_matches("task ").trim();
    let task_title = tail[open_idx + 1..].rsplit(')').next().unwrap_or("").trim();
    if task_id.is_empty() {
        return None;
    }
    Some((task_id.to_string(), task_title.to_string()))
}

fn parse_cli_marker(line: &str) -> Option<String> {
    let needle = "CLI provider command started for ";
    let rest = line.split_once(needle)?.1;
    let task_id = rest.split(':').next().unwrap_or("").trim();
    if task_id.is_empty() {
        None
    } else {
        Some(task_id.to_string())
    }
}

fn recent_log_lines(content: &str, limit: usize) -> Vec<String> {
    let mut lines = content
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(|line| line.to_string())
        .collect::<Vec<_>>();
    if lines.len() > limit {
        lines = lines.split_off(lines.len() - limit);
    }
    lines
}

fn read_tail(path: &Path, byte_limit: usize) -> Result<String> {
    let mut file = File::open(path).with_context(|| format!("open log file {}", path.display()))?;
    let size = file.metadata()?.len() as usize;
    let start = size.saturating_sub(byte_limit);
    file.seek(SeekFrom::Start(start as u64))?;
    let mut buf = Vec::new();
    file.read_to_end(&mut buf)?;
    Ok(String::from_utf8_lossy(&buf).to_string())
}

fn parse_log(content: &str, is_active: bool, rooms: &Map<String, Value>) -> Value {
    let mut state = empty_state();

    if !is_active {
        set_state_field(&mut state, "status", Value::String("Offline".to_string()));
        set_state_field(&mut state, "room", Value::String("Lobby".to_string()));
        set_state_field(&mut state, "task", Value::String("Node inactive".to_string()));
        return state;
    }

    if content.trim().is_empty() {
        return state;
    }

    let lines = recent_log_lines(content, 40);
    let history = {
        let mut completed = Vec::new();
        for line in &lines {
            if let Some(task_id) = parse_completed_task_id(line) {
                push_completed_history(&mut completed, Some(&task_id));
            }
        }
        completed
    };

    set_state_field(
        &mut state,
        "logs",
        Value::Array(lines.iter().cloned().map(Value::String).collect()),
    );
    set_state_field(
        &mut state,
        "history",
        Value::Array(history.into_iter().map(Value::String).collect()),
    );

    let mut processing_line: Option<(usize, String, String)> = None;
    let mut cli_line: Option<(usize, String)> = None;
    let mut done_idx: usize = 0;

    for (idx, line) in lines.iter().enumerate() {
        if line.contains("completed with status") || line.contains("→ status=") {
            done_idx = idx;
        }

        if let Some((task_id, task_title)) = parse_processing_marker(line) {
            processing_line = Some((idx, task_id, task_title));
        }

        if let Some(task_id) = parse_cli_marker(line) {
            cli_line = Some((idx, task_id));
        }
    }

    if let Some((processing_idx, task_id, task_title)) = processing_line {
        if processing_idx > done_idx {
            set_state_field(&mut state, "status", Value::String("Working".to_string()));
            set_state_field(
                &mut state,
                "room",
                Value::String(default_room(rooms, "working", "Office").to_string()),
            );
            set_state_field(&mut state, "task_id", Value::String(task_id.clone()));
            set_state_field(
                &mut state,
                "task",
                Value::String(if task_title.is_empty() {
                    format!("Task {task_id}")
                } else {
                    task_title
                }),
            );

            if let Some((cli_idx, _cli_task_id)) = cli_line {
                if cli_idx > processing_idx {
                    set_state_field(&mut state, "status", Value::String("Executing".to_string()));
                    set_state_field(&mut state, "room", Value::String("Codex / Node".to_string()));
                }
            }
            return state;
        }
    }

    if let Some((cli_idx, task_id)) = cli_line {
        if cli_idx > done_idx {
            set_state_field(&mut state, "status", Value::String("Executing".to_string()));
            set_state_field(&mut state, "room", Value::String("Codex / Node".to_string()));
            set_state_field(&mut state, "task_id", Value::String(task_id.clone()));
            set_state_field(
                &mut state,
                "task",
                Value::String(format!("Task {task_id}")),
            );
            return state;
        }
    }

    state
}

fn parse_db_state(
    db_path: Option<&Path>,
    agent_id: &str,
    is_active: bool,
    rooms: &Map<String, Value>,
) -> Value {
    let mut state = empty_state();
    let Some(db_path) = db_path else {
        if !is_active {
            set_state_field(&mut state, "status", Value::String("Offline".to_string()));
            set_state_field(&mut state, "room", Value::String("Lobby".to_string()));
            set_state_field(&mut state, "task", Value::String("Node inactive".to_string()));
        }
        return state;
    };

    if !db_path.exists() {
        if !is_active {
            set_state_field(&mut state, "status", Value::String("Offline".to_string()));
            set_state_field(&mut state, "room", Value::String("Lobby".to_string()));
            set_state_field(&mut state, "task", Value::String("Node inactive".to_string()));
        }
        return state;
    }

    let conn = match Connection::open(db_path) {
        Ok(conn) => conn,
        Err(_) => return state,
    };

    let latest_event = conn
        .query_row(
            r#"
            SELECT event_type, task_identifier, task_title, created_at
            FROM agent_events
            WHERE agent_id = ?
            ORDER BY id DESC LIMIT 1
            "#,
            params![agent_id],
            |row| {
                Ok((
                    row.get::<_, Option<String>>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, Option<String>>(3)?,
                ))
            },
        )
        .ok();

    let mut recent_runs = Vec::new();
    if let Ok(mut stmt) = conn.prepare(
        r#"
        SELECT task_identifier, status, summary, finished_at
        FROM runs
        WHERE agent_id = ?
        ORDER BY id DESC LIMIT 10
        "#,
    ) {
        if let Ok(rows) = stmt.query_map(params![agent_id], |row| {
            Ok((
                row.get::<_, Option<String>>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<String>>(3)?,
            ))
        }) {
            for row in rows.flatten() {
                recent_runs.push(row);
            }
        }
    }

    let mut event_logs = Vec::new();
    if let Ok(mut stmt) = conn.prepare(
        r#"
        SELECT event_type, task_identifier, task_title, created_at
        FROM agent_events
        WHERE agent_id = ?
        ORDER BY id DESC LIMIT 20
        "#,
    ) {
        if let Ok(rows) = stmt.query_map(params![agent_id], |row| {
            Ok((
                row.get::<_, Option<String>>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<String>>(3)?,
            ))
        }) {
            for row in rows.flatten() {
                let (event_type, task_identifier, task_title, _created_at) = row;
                let et = event_type.unwrap_or_else(|| "event".to_string());
                let tid = task_identifier.unwrap_or_default();
                let title = task_title.unwrap_or_default();
                let mut line = format!("[{et}]");
                if !tid.trim().is_empty() {
                    line.push(' ');
                    line.push_str(tid.trim());
                }
                if !title.trim().is_empty() {
                    line.push(' ');
                    line.push_str(title.trim());
                }
                event_logs.push(line);
            }
        }
    }

    let recent_run_logs = recent_runs
        .iter()
        .filter_map(|(task_identifier, status, summary, _finished_at)| {
            Some(format!(
                "{} {}: {}",
                task_identifier.clone().unwrap_or_default(),
                status.clone().unwrap_or_default(),
                summary.clone().unwrap_or_default()
            ))
        })
        .collect::<Vec<_>>();

    let recent_history = recent_runs
        .iter()
        .filter_map(|(task_identifier, status, _summary, _finished_at)| {
            let normalized = status.as_deref().unwrap_or_default().trim().to_lowercase();
            if normalized == "completed" || normalized == "success" {
                task_identifier.clone()
            } else {
                None
            }
        })
        .fold(Vec::<String>::new(), |mut history, task_identifier| {
            push_completed_history(&mut history, Some(&task_identifier));
            history
        });

    let mut logs = Vec::new();
    logs.extend(event_logs.iter().cloned());
    logs.extend(recent_run_logs);
    logs.truncate(40);
    set_state_field(
        &mut state,
        "logs",
        Value::Array(logs.into_iter().map(Value::String).collect()),
    );
    set_state_field(
        &mut state,
        "history",
        Value::Array(recent_history.into_iter().map(Value::String).collect()),
    );

    if let Some((event_type, task_identifier, task_title, created_at)) = latest_event {
        let et = event_type.unwrap_or_default();
        let tid = task_identifier.unwrap_or_default();
        let title = task_title.unwrap_or_default();
        let task_text = if title.trim().is_empty() {
            if tid.trim().is_empty() {
                "Awaiting next directive".to_string()
            } else {
                format!("Task {tid}")
            }
        } else {
            title
        };

        match et.as_str() {
            "task_start" => {
                set_state_field(&mut state, "status", Value::String("Working".to_string()));
                set_state_field(
                    &mut state,
                    "room",
                    Value::String(default_room(rooms, "working", "Office").to_string()),
                );
                if !tid.trim().is_empty() {
                    set_state_field(&mut state, "task_id", Value::String(tid.clone()));
                }
                set_state_field(&mut state, "task", Value::String(task_text));
            }
            "task_done" => {
                set_state_field(&mut state, "status", Value::String("Idle".to_string()));
                set_state_field(
                    &mut state,
                    "room",
                    Value::String(default_room(rooms, "idle", "Lobby").to_string()),
                );
                set_state_field(&mut state, "task_id", Value::Null);
                set_state_field(
                    &mut state,
                    "task",
                    Value::String("Awaiting next directive".to_string()),
                );
            }
            "task_blocked" => {
                set_state_field(&mut state, "status", Value::String("Blocked".to_string()));
                set_state_field(
                    &mut state,
                    "room",
                    Value::String(default_room(rooms, "waiting", "Queue").to_string()),
                );
                if !tid.trim().is_empty() {
                    set_state_field(&mut state, "task_id", Value::String(tid.clone()));
                }
                set_state_field(&mut state, "task", Value::String(task_text));
            }
            "task_failed" => {
                set_state_field(&mut state, "status", Value::String("Error".to_string()));
                set_state_field(
                    &mut state,
                    "room",
                    Value::String(default_room(rooms, "waiting", "Queue").to_string()),
                );
                if !tid.trim().is_empty() {
                    set_state_field(&mut state, "task_id", Value::String(tid.clone()));
                }
                set_state_field(&mut state, "task", Value::String(task_text));
            }
            "idle" | "cycle_start" => {
                set_state_field(&mut state, "status", Value::String("Idle".to_string()));
                set_state_field(
                    &mut state,
                    "room",
                    Value::String(default_room(rooms, "idle", "Lobby").to_string()),
                );
                set_state_field(&mut state, "task_id", Value::Null);
                set_state_field(
                    &mut state,
                    "task",
                    Value::String("Awaiting next directive".to_string()),
                );
            }
            _ => {
                set_state_field(&mut state, "status", Value::String("Standby".to_string()));
                set_state_field(&mut state, "room", Value::String("Home".to_string()));
                if !tid.trim().is_empty() {
                    set_state_field(&mut state, "task_id", Value::String(tid.clone()));
                }
                set_state_field(&mut state, "task", Value::String(task_text));
            }
        }

        let fresh_db = db_path
            .metadata()
            .and_then(|metadata| metadata.modified())
            .ok()
            .and_then(|modified| modified.elapsed().ok())
            .map(|elapsed| elapsed < Duration::from_secs(180))
            .unwrap_or(false);

        let mut status = state.get("status").and_then(Value::as_str).unwrap_or("").to_string();
        if fresh_db && matches!(status.as_str(), "Standby" | "Idle") {
            set_state_field(&mut state, "status", Value::String("Ready".to_string()));
            set_state_field(
                &mut state,
                "room",
                Value::String(default_room(rooms, "idle", "Lobby").to_string()),
            );
            status = "Ready".to_string();
        }

        if !is_active && !matches!(status.as_str(), "Working" | "Executing" | "Ready") {
            set_state_field(&mut state, "status", Value::String("Offline".to_string()));
            set_state_field(&mut state, "room", Value::String("Lobby".to_string()));
            set_state_field(&mut state, "task", Value::String("Node inactive".to_string()));
        }

        let _ = created_at;
        return state;
    }

    if !is_active {
        set_state_field(&mut state, "status", Value::String("Offline".to_string()));
        set_state_field(&mut state, "room", Value::String("Lobby".to_string()));
        set_state_field(&mut state, "task", Value::String("Node inactive".to_string()));
    }

    state
}

fn build_snapshot(app: &AppHandle) -> Result<Vec<Value>> {
    let root = project_root(app)?;
    let store = ControlPlaneStore::new(app).context("open control plane store")?;
    let agents = store.list_agents().context("list agents")?;
    let service_lookup = native_services()
        .ok()
        .map(|response| {
            response
                .items
                .into_iter()
                .map(|service| (service.name, service.pid.is_some()))
                .collect::<HashMap<_, _>>()
        })
        .unwrap_or_default();

    let mut items = Vec::new();
    for agent in agents {
        let Some(agent_id) = agent.get("id").and_then(Value::as_str).map(str::trim).filter(|value| !value.is_empty()) else {
            continue;
        };

        let role = agent.get("role").and_then(Value::as_str).map(str::to_string);
        let emoji = agent.get("emoji").and_then(Value::as_str).map(str::to_string);
        let color = agent.get("color").and_then(Value::as_str).map(str::to_string);
        let runtime = agent
            .get("runtime")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        let rooms = agent
            .get("rooms")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        let launchd = agent
            .get("launchd")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();

        let default_lock = Some(root.join(format!("data/agents/{agent_id}/.run.lock")));
        let default_log = Some(root.join(format!("data/agents/{agent_id}/{agent_id}.log")));
        let default_db = Some(root.join(format!("data/agents/{agent_id}/state.db")));

        let lock_path = resolve_existing_path(&[
            runtime
                .get("lock")
                .and_then(Value::as_str)
                .map(|value| expand_path(&root, value)),
            default_lock,
        ]);
        let log_path = resolve_existing_path(&[
            runtime
                .get("log")
                .and_then(Value::as_str)
                .map(|value| expand_path(&root, value)),
            default_log,
        ]);
        let db_path = resolve_existing_path(&[
            runtime
                .get("db")
                .and_then(Value::as_str)
                .map(|value| expand_path(&root, value)),
            default_db,
        ]);

        let label = launchd
            .get("label")
            .and_then(Value::as_str)
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| format!("com.agentctrl.{agent_id}"));
        let service_active = service_lookup.get(&label).copied().unwrap_or(false);
        let is_active = lock_path.as_ref().map(|path| path.exists()).unwrap_or(false) || service_active;

        let mut state = parse_db_state(db_path.as_deref(), agent_id, is_active, &rooms);

        let log_content = log_path
            .as_ref()
            .and_then(|path| read_tail(path, LOG_TAIL_BYTES).ok())
            .unwrap_or_default();

        let status = state
            .get("status")
            .and_then(Value::as_str)
            .unwrap_or("Standby")
            .to_string();
        if status == "Standby" {
            state = parse_log(&log_content, is_active, &rooms);
        } else if !log_content.trim().is_empty() {
            let tail_lines = recent_log_lines(&log_content, 20);
            append_tail_logs(&mut state, &tail_lines);
        }

        set_state_field(&mut state, "id", Value::String(agent_id.to_string()));
        if let Some(role) = role {
            set_state_field(&mut state, "role", Value::String(role));
        }
        if let Some(emoji) = emoji {
            set_state_field(&mut state, "emoji", Value::String(emoji));
        }
        if let Some(color) = color {
            set_state_field(&mut state, "color", Value::String(color));
        }
        set_state_field(&mut state, "active", Value::Bool(is_active));

        items.push(state);
    }

    Ok(items)
}

fn emit_message(app: &AppHandle, message: StreamMessage) -> Result<()> {
    app.emit(STREAM_EVENT_NAME, message)
        .map_err(|error| anyhow!(error.to_string()))
}

fn spawn_agent_stream_task(app: AppHandle) -> JoinHandle<()> {
    tauri::async_runtime::spawn(async move {
        let mut backoff_index = 0usize;

        let _ = emit_message(&app, status_message(ConnectionState::Connecting, None));

        loop {
            match build_snapshot(&app) {
                Ok(items) => {
                    let _ = emit_message(&app, snapshot_message(items));
                    backoff_index = 0;
                    tokio::time::sleep(Duration::from_secs(2)).await;
                }
                Err(error) => {
                    let message = error.to_string();
                    log::warn!("agent stream snapshot failed: {message}");
                    let _ = emit_message(
                        &app,
                        status_message(ConnectionState::Disconnected, Some(message)),
                    );
                    let delay = BACKOFF_MS[backoff_index.min(BACKOFF_MS.len() - 1)];
                    backoff_index = backoff_index.saturating_add(1);
                    tokio::time::sleep(Duration::from_millis(delay)).await;
                    let _ = emit_message(&app, status_message(ConnectionState::Connecting, None));
                }
            }
        }
    })
}

#[tauri::command]
pub fn stream_agent_states(app: AppHandle, state: State<'_, AppState>) -> std::result::Result<(), String> {
    let mut guard = state.agent_stream.lock().map_err(|e| e.to_string())?;
    if guard.is_some() {
        return Ok(());
    }

    if let Some(handle) = guard.take() {
        handle.abort();
    }

    let handle = spawn_agent_stream_task(app);
    *guard = Some(handle);
    Ok(())
}
