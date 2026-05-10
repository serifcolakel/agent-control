use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use anyhow::{Context, Result};
use rusqlite::{params, Connection};
use serde::Serialize;
use serde_json::{json, Value};
use tauri::{ipc::Channel, AppHandle, Emitter, Manager};

use crate::control_plane::ControlPlaneStore;

const SNAPSHOT_INTERVAL: Duration = Duration::from_secs(2);
const ERROR_BACKOFF_MS: [u64; 5] = [500, 1_000, 2_000, 4_000, 8_000];
const LOG_TAIL_BYTES: u64 = 20_000;

#[derive(Debug, Clone, Serialize)]
struct StreamAgentState {
    id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    role: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    emoji: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    color: Option<String>,
    status: String,
    room: String,
    task: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    task_id: Option<String>,
    history: Vec<String>,
    logs: Vec<String>,
    active: bool,
}

#[derive(Debug, Clone)]
struct LatestEvent {
    event_type: Option<String>,
    task_identifier: Option<String>,
    task_title: Option<String>,
    age_seconds: Option<i64>,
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
        .map_err(|e| e.to_string())
        .or_else(|_| Err("could not resolve project root".to_string()))
        .map_err(anyhow::Error::msg)
}

fn project_path(root: &Path, raw: Option<&str>, fallback: impl FnOnce() -> PathBuf) -> PathBuf {
    let path = raw
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(fallback);
    if path.is_absolute() {
        path
    } else {
        root.join(path)
    }
}

fn read_tail(path: &Path, max_bytes: u64) -> String {
    let Ok(mut file) = File::open(path) else {
        return String::new();
    };

    let Ok(size) = file.metadata().map(|meta| meta.len()) else {
        return String::new();
    };

    let start = size.saturating_sub(max_bytes);
    if file.seek(SeekFrom::Start(start)).is_err() {
        return String::new();
    }

    let mut buf = Vec::new();
    if file.read_to_end(&mut buf).is_err() {
        return String::new();
    }

    String::from_utf8_lossy(&buf).into_owned()
}

fn split_lines(content: &str) -> Vec<&str> {
    content
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .collect()
}

fn parse_processing_line(line: &str) -> Option<(String, String)> {
    let marker = line.rfind("Processing ")?;
    let mut rest = line[marker + "Processing ".len()..].trim();
    if let Some(next) = rest.strip_prefix("task ") {
        rest = next.trim();
    }

    let (task_id, task_desc) = rest.split_once('(')?;
    let task_id = task_id.trim().to_string();
    let task_desc = task_desc.trim_end_matches(')').trim().to_string();
    if task_id.is_empty() {
        None
    } else {
        Some((task_id, task_desc))
    }
}

fn parse_cli_start_line(line: &str) -> Option<String> {
    let marker = "CLI provider command started for ";
    let idx = line.rfind(marker)?;
    let rest = line[idx + marker.len()..].trim();
    let task_id = rest.split(':').next()?.trim();
    if task_id.is_empty() {
        None
    } else {
        Some(task_id.to_string())
    }
}

fn parse_completed_task(line: &str) -> Option<String> {
    if !(line.contains("completed with status=success") || line.contains("→ status=success")) {
        return None;
    }

    let rest = line.split("Task ").nth(1)?;
    let task_id = rest
        .split(|ch: char| ch.is_whitespace() || ch == '(' || ch == '→')
        .next()?
        .trim();
    if task_id.is_empty() {
        None
    } else {
        Some(task_id.to_string())
    }
}

fn native_service_names() -> HashSet<String> {
    let mut names = HashSet::new();

    if cfg!(target_os = "macos") {
        if let Ok(output) = Command::new("/bin/launchctl").arg("list").output() {
            let stdout = String::from_utf8_lossy(&output.stdout);
            for line in stdout.lines().skip(1) {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let parts: Vec<&str> = trimmed.split_whitespace().collect();
                if parts.len() < 3 {
                    continue;
                }
                names.insert(parts[2].to_string());
            }
        }
    } else if cfg!(target_os = "linux") {
        if let Ok(output) = Command::new("/bin/systemctl")
            .args(["--user", "list-units", "--type=service", "--all", "--no-legend", "--no-pager"])
            .output()
        {
            let stdout = String::from_utf8_lossy(&output.stdout);
            for line in stdout.lines() {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let parts: Vec<&str> = trimmed.split_whitespace().collect();
                if let Some(name) = parts.first() {
                    names.insert((*name).to_string());
                }
            }
        }
    }

    names
}

fn resolve_existing_path(candidates: &[Option<PathBuf>]) -> Option<PathBuf> {
    candidates.iter().flatten().find(|path| path.exists()).cloned()
}

fn rooms_map(agent: &Value) -> HashMap<String, String> {
    agent
        .get("rooms")
        .and_then(Value::as_object)
        .map(|rooms| {
            rooms
                .iter()
                .filter_map(|(key, value)| value.as_str().map(|text| (key.clone(), text.to_string())))
                .collect::<HashMap<_, _>>()
        })
        .unwrap_or_default()
}

fn service_active(agent: &Value, running_services: &HashSet<String>) -> bool {
    let id = agent.get("id").and_then(Value::as_str).unwrap_or("").trim();
    if id.is_empty() {
        return false;
    }

    let launchd = agent.get("launchd").and_then(Value::as_object);
    let label_prefix = launchd
        .and_then(|value| value.get("label_prefix"))
        .and_then(Value::as_str)
        .unwrap_or("com.agentctrl")
        .trim()
        .trim_end_matches('.');
    let explicit_label = launchd
        .and_then(|value| value.get("label"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let expected_label = explicit_label
        .map(str::to_string)
        .unwrap_or_else(|| format!("{label_prefix}.{id}"));

    running_services
        .iter()
        .any(|name| name == &expected_label || name.starts_with(&expected_label))
}

fn load_latest_event(conn: &Connection, agent_id: &str) -> Result<Option<LatestEvent>> {
    let row = conn.query_row(
        r#"
        SELECT
            event_type,
            task_identifier,
            task_title,
            CAST(strftime('%s', 'now') - strftime('%s', created_at) AS INTEGER) AS age_seconds
        FROM agent_events
        WHERE agent_id = ?
        ORDER BY id DESC
        LIMIT 1
        "#,
        params![agent_id],
        |row| {
            Ok(LatestEvent {
                event_type: row.get::<_, Option<String>>(0)?,
                task_identifier: row.get::<_, Option<String>>(1)?,
                task_title: row.get::<_, Option<String>>(2)?,
                age_seconds: row.get::<_, Option<i64>>(3)?,
            })
        },
    );

    match row {
        Ok(event) => Ok(Some(event)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(err) => Err(err.into()),
    }
}

fn load_recent_runs(conn: &Connection, agent_id: &str) -> Result<Vec<(String, String, String)>> {
    let mut stmt = conn.prepare(
        r#"
        SELECT task_identifier, status, summary
        FROM runs
        WHERE agent_id = ?
        ORDER BY id DESC
        LIMIT 10
        "#,
    )?;
    let rows = stmt.query_map(params![agent_id], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
        ))
    })?;

    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

fn load_recent_events(conn: &Connection, agent_id: &str) -> Result<Vec<(String, Option<String>, Option<String>)>> {
    let mut stmt = conn.prepare(
        r#"
        SELECT event_type, task_identifier, task_title
        FROM agent_events
        WHERE agent_id = ?
        ORDER BY id DESC
        LIMIT 20
        "#,
    )?;
    let rows = stmt.query_map(params![agent_id], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, Option<String>>(1)?,
            row.get::<_, Option<String>>(2)?,
        ))
    })?;

    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

fn build_log_entries(recent_events: &[(String, Option<String>, Option<String>)], recent_runs: &[(String, String, String)]) -> Vec<String> {
    let mut logs = Vec::new();

    for (event_type, task_identifier, task_title) in recent_events.iter().rev() {
        let tid = task_identifier.as_deref().unwrap_or("-");
        let title = task_title.as_deref().unwrap_or("");
        logs.push(format!("[{event_type}] {tid} {title}").trim().to_string());
    }

    for (task_identifier, status, summary) in recent_runs.iter().rev() {
        logs.push(format!("{task_identifier} {status}: {summary}"));
    }

    logs
}

fn derive_state_from_log(
    state: &mut StreamAgentState,
    content: &str,
    is_active: bool,
    rooms: &HashMap<String, String>,
) {
    if !is_active {
        state.status = "Offline".to_string();
        state.room = rooms.get("idle").cloned().unwrap_or_else(|| "Lobby".to_string());
        state.task = "Node inactive".to_string();
        state.task_id = None;
        return;
    }

    let lines = split_lines(content);
    if lines.is_empty() {
        return;
    }

    let mut history = Vec::new();
    let mut last_processing: Option<(usize, String, String)> = None;
    let mut last_cli: Option<(usize, String)> = None;
    let mut last_done_idx: Option<usize> = None;

    for (idx, line) in lines.iter().enumerate() {
        if let Some(task_id) = parse_completed_task(line) {
            if !history.contains(&task_id) {
                history.push(task_id);
            }
            last_done_idx = Some(idx);
        }

        if let Some((task_id, task_desc)) = parse_processing_line(line) {
            last_processing = Some((idx, task_id, task_desc));
        }

        if let Some(task_id) = parse_cli_start_line(line) {
            last_cli = Some((idx, task_id));
        }
    }

    if !history.is_empty() {
        history.reverse();
        history.truncate(10);
        state.history = history;
    }

    let done_idx = last_done_idx.unwrap_or(usize::MAX);
    if let Some((idx, task_id, task_desc)) = last_processing {
        if idx > done_idx {
            state.status = "Working".to_string();
            state.room = rooms.get("working").cloned().unwrap_or_else(|| "Office".to_string());
            state.task_id = Some(task_id.clone());
            state.task = task_desc;
            if let Some((cli_idx, _)) = last_cli {
                if cli_idx > idx {
                    state.status = "Executing".to_string();
                    state.room = "Codex / Node".to_string();
                }
            }
            return;
        }
    }

    if let Some((idx, task_id)) = last_cli {
        if idx > done_idx {
            state.status = "Executing".to_string();
            state.room = "Codex / Node".to_string();
            state.task_id = Some(task_id.clone());
            state.task = task_id;
            return;
        }
    }

    if state.status == "Standby" {
        state.status = "Ready".to_string();
        state.room = rooms.get("idle").cloned().unwrap_or_else(|| "Lobby".to_string());
    }
}

fn derive_state_from_event(state: &mut StreamAgentState, event: &LatestEvent, rooms: &HashMap<String, String>) {
    let event_type = event.event_type.as_deref().unwrap_or("").trim();
    let task_id = event.task_identifier.clone().unwrap_or_default();
    let task_title = event.task_title.clone().unwrap_or_default();
    let task_text = if task_title.is_empty() {
        if task_id.is_empty() {
            "Awaiting next directive".to_string()
        } else {
            format!("Task {task_id}")
        }
    } else {
        task_title
    };

    match event_type {
        "task_start" => {
            state.status = "Working".to_string();
            state.room = rooms.get("working").cloned().unwrap_or_else(|| "Office".to_string());
            state.task_id = if task_id.is_empty() { None } else { Some(task_id) };
            state.task = task_text;
        }
        "task_done" => {
            state.status = "Idle".to_string();
            state.room = rooms.get("idle").cloned().unwrap_or_else(|| "Lobby".to_string());
            state.task_id = None;
            state.task = "Awaiting next directive".to_string();
        }
        "task_blocked" => {
            state.status = "Blocked".to_string();
            state.room = rooms.get("waiting").cloned().unwrap_or_else(|| "Queue".to_string());
            state.task_id = if task_id.is_empty() { None } else { Some(task_id) };
            state.task = task_text;
        }
        "task_failed" => {
            state.status = "Error".to_string();
            state.room = rooms.get("waiting").cloned().unwrap_or_else(|| "Queue".to_string());
            state.task_id = if task_id.is_empty() { None } else { Some(task_id) };
            state.task = task_text;
        }
        "idle" | "cycle_start" => {
            state.status = "Idle".to_string();
            state.room = rooms.get("idle").cloned().unwrap_or_else(|| "Lobby".to_string());
            state.task_id = None;
            state.task = "Awaiting next directive".to_string();
        }
        _ => {
            state.status = "Standby".to_string();
            state.room = "Home".to_string();
            state.task_id = if task_id.is_empty() { None } else { Some(task_id) };
            state.task = task_text;
        }
    }

    if event.age_seconds.is_some_and(|age| age < 180) && matches!(state.status.as_str(), "Standby" | "Idle") {
        state.status = "Ready".to_string();
        state.room = rooms.get("idle").cloned().unwrap_or_else(|| "Lobby".to_string());
    }
}

fn build_state_for_agent(
    agent: &Value,
    project_root: &Path,
    running_services: &HashSet<String>,
) -> StreamAgentState {
    let id = agent
        .get("id")
        .and_then(Value::as_str)
        .unwrap_or("unknown")
        .trim()
        .to_string();
    let role = agent.get("role").and_then(Value::as_str).map(str::to_string);
    let emoji = agent.get("emoji").and_then(Value::as_str).map(str::to_string);
    let color = agent.get("color").and_then(Value::as_str).map(str::to_string);
    let runtime = agent.get("runtime").and_then(Value::as_object);
    let rooms = rooms_map(agent);

    let db_path = resolve_existing_path(&[
        runtime
            .and_then(|value| value.get("db"))
            .and_then(Value::as_str)
            .map(|raw| project_path(project_root, Some(raw), || {
                PathBuf::from(format!("data/agents/{id}/state.db"))
            })),
        Some(project_root.join(format!("data/agents/{id}/state.db"))),
    ]);
    let lock_path = resolve_existing_path(&[
        runtime
            .and_then(|value| value.get("lock"))
            .and_then(Value::as_str)
            .map(|raw| project_path(project_root, Some(raw), || {
                PathBuf::from(format!("data/agents/{id}/.run.lock"))
            })),
        Some(project_root.join(format!("data/agents/{id}/.run.lock"))),
    ]);
    let log_path = resolve_existing_path(&[
        runtime
            .and_then(|value| value.get("log"))
            .and_then(Value::as_str)
            .map(|raw| project_path(project_root, Some(raw), || {
                PathBuf::from(format!("data/agents/{id}/{id}.log"))
            })),
        Some(project_root.join(format!("data/agents/{id}/{id}.log"))),
    ]);

    let service_active = service_active(agent, running_services);
    let is_active = lock_path.as_ref().is_some_and(|path| path.exists()) || service_active;

    let mut state = StreamAgentState {
        id: id.clone(),
        role,
        emoji,
        color,
        status: "Standby".to_string(),
        room: "Home".to_string(),
        task: "Awaiting next directive".to_string(),
        task_id: None,
        history: Vec::new(),
        logs: Vec::new(),
        active: is_active,
    };

    let mut recent_events = Vec::new();
    let mut recent_runs = Vec::new();

    if let Some(path) = db_path.as_ref().filter(|path| path.exists()) {
        if let Ok(conn) = Connection::open(path) {
            if let Ok(Some(event)) = load_latest_event(&conn, &id) {
                derive_state_from_event(&mut state, &event, &rooms);
            }

            if let Ok(rows) = load_recent_events(&conn, &id) {
                recent_events = rows;
            }
            if let Ok(rows) = load_recent_runs(&conn, &id) {
                recent_runs = rows;
                state.history = recent_runs
                    .iter()
                    .filter(|(_, status, _)| status == "success")
                    .map(|(task_identifier, _, _)| task_identifier.clone())
                    .take(10)
                    .collect();
                state.logs = recent_runs
                    .iter()
                    .map(|(task_identifier, status, summary)| format!("{task_identifier} {status}: {summary}"))
                    .take(20)
                    .collect();
            }
        }
    }

    if state.status == "Standby" {
        if let Some(path) = log_path.as_ref().filter(|path| path.exists()) {
            let content = read_tail(path, LOG_TAIL_BYTES);
            derive_state_from_log(&mut state, &content, is_active, &rooms);
            let tail_lines = split_lines(&content);
            if !tail_lines.is_empty() {
                state.logs = tail_lines.into_iter().rev().take(40).map(str::to_string).collect::<Vec<_>>();
                state.logs.reverse();
            }
        }
    }

    let mut logs = build_log_entries(&recent_events, &recent_runs);
    if let Some(path) = log_path.as_ref().filter(|path| path.exists()) {
        let content = read_tail(path, LOG_TAIL_BYTES);
        let tail_lines = split_lines(&content);
        if !tail_lines.is_empty() {
            logs.extend(tail_lines.into_iter().map(str::to_string));
        }
    }
    if !logs.is_empty() {
        logs.reverse();
        logs.truncate(40);
        logs.reverse();
        state.logs = logs;
    }

    if !is_active && !matches!(state.status.as_str(), "Working" | "Executing" | "Ready") {
        state.status = "Offline".to_string();
        state.room = rooms.get("idle").cloned().unwrap_or_else(|| "Lobby".to_string());
        state.task = "Node inactive".to_string();
        state.task_id = None;
    }

    state
}

fn collect_stream_snapshot(app: &AppHandle) -> Result<Vec<StreamAgentState>> {
    let store = ControlPlaneStore::new(app).context("open control plane store")?;
    let project_root = project_root(app)?;
    let agents = store.list_agents().context("load agents")?;
    let running_services = native_service_names();

    let mut items = Vec::new();
    for agent in agents {
        if agent.get("id").and_then(Value::as_str).is_none() {
            continue;
        }
        items.push(build_state_for_agent(&agent, &project_root, &running_services));
    }
    Ok(items)
}

fn snapshot_message(items: &[StreamAgentState]) -> Result<Value> {
    Ok(json!({
        "kind": "snapshot",
        "items": serde_json::to_value(items)?,
    }))
}

fn status_message(connection: &str, error: Option<String>) -> Value {
    match error {
        Some(error) => json!({
            "kind": "status",
            "connection": connection,
            "error": error,
        }),
        None => json!({
            "kind": "status",
            "connection": connection,
        }),
    }
}

fn emit_snapshot(app: &AppHandle, items: &[StreamAgentState]) {
    if let Ok(payload) = snapshot_message(items) {
        let _ = app.emit("agent-stream", payload);
    }
}

fn emit_status(app: &AppHandle, connection: &str, error: Option<String>) {
    let _ = app.emit("agent-stream", status_message(connection, error));
}

#[tauri::command]
pub fn stream_agent_states(app: AppHandle, channel: Channel<Value>) -> std::result::Result<(), String> {
    let app_for_task = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut backoff_index = 0usize;

        loop {
            emit_status(&app_for_task, "connecting", None);
            if channel.send(status_message("connecting", None)).is_err() {
                break;
            }

            match collect_stream_snapshot(&app_for_task) {
                Ok(items) => {
                    emit_status(&app_for_task, "connected", None);
                    if channel.send(status_message("connected", None)).is_err() {
                        break;
                    }
                    emit_snapshot(&app_for_task, &items);
                    match snapshot_message(&items) {
                        Ok(message) => {
                            if channel.send(message).is_err() {
                                break;
                            }
                        }
                        Err(err) => {
                            let message = err.to_string();
                            emit_status(&app_for_task, "disconnected", Some(message.clone()));
                            if channel.send(status_message("disconnected", Some(message))).is_err() {
                                break;
                            }
                            let delay = ERROR_BACKOFF_MS[backoff_index.min(ERROR_BACKOFF_MS.len() - 1)];
                            backoff_index = backoff_index.saturating_add(1);
                            tokio::time::sleep(Duration::from_millis(delay)).await;
                            continue;
                        }
                    }
                    backoff_index = 0;
                    tokio::time::sleep(SNAPSHOT_INTERVAL).await;
                }
                Err(err) => {
                    let message = err.to_string();
                    emit_status(&app_for_task, "disconnected", Some(message.clone()));
                    if channel.send(status_message("disconnected", Some(message))).is_err() {
                        break;
                    }
                    let delay = ERROR_BACKOFF_MS[backoff_index.min(ERROR_BACKOFF_MS.len() - 1)];
                    backoff_index = backoff_index.saturating_add(1);
                    tokio::time::sleep(Duration::from_millis(delay)).await;
                }
            }
        }
    });

    Ok(())
}
