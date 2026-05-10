use crate::control_plane::ControlPlaneStore;
use crate::AppState;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::{AppHandle, Manager};

const DEFAULT_LEGACY_FOLDERS: &[&str] = &[
    "po-analysis",
    "dev",
    "agent-office",
    "review",
    "reviewer-agent",
    "tester-agent",
];

#[derive(Debug, Deserialize)]
struct ItemsResponse {
    items: HashMap<String, String>,
}

#[derive(Debug, Deserialize)]
struct AgentUpsertResponse {
    agent: Option<Value>,
}

#[derive(Debug, Deserialize)]
struct OpenRouterResponse {
    choices: Vec<OpenRouterChoice>,
}

#[derive(Debug, Deserialize)]
struct OpenRouterChoice {
    message: OpenRouterMessage,
}

#[derive(Debug, Deserialize)]
struct OpenRouterMessage {
    content: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct LegacyImportItem {
    pub folder: String,
    pub agent_id: String,
}

#[derive(Debug, Serialize)]
pub struct LegacyImportSkipped {
    pub folder: String,
    pub reason: String,
}

#[derive(Debug, Serialize)]
pub struct LegacyImportResponse {
    pub ok: bool,
    pub imported: Vec<LegacyImportItem>,
    pub skipped: Vec<LegacyImportSkipped>,
    pub count: usize,
}

#[derive(Debug, Serialize)]
pub struct ImprovePromptResponse {
    pub ok: bool,
    pub improved_prompt: String,
    pub model: String,
}

#[derive(Debug, Deserialize)]
pub struct ApiRequestInput {
    pub path: String,
    pub method: String,
    pub body: Option<Value>,
    pub timeout_ms: Option<u64>,
}

#[derive(Debug, Serialize)]
pub struct PromptLibraryItem {
    pub name: String,
    pub path: String,
    pub content: String,
}

#[derive(Debug, Serialize)]
pub struct PromptLibraryResponse {
    pub items: Vec<PromptLibraryItem>,
}

#[derive(Debug, Serialize)]
pub struct RuntimeInspectorEvent {
    pub event_type: Option<String>,
    pub task_identifier: Option<String>,
    pub task_title: Option<String>,
    pub created_at: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct RuntimeInspectorDb {
    pub exists: bool,
    pub tables: HashMap<String, Option<u64>>,
    pub last_events: Vec<RuntimeInspectorEvent>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct RuntimeInspectorLock {
    pub exists: bool,
    pub content: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct RuntimeInspectorItem {
    pub id: Option<String>,
    pub db_path: Option<String>,
    pub lock_path: Option<String>,
    pub db: RuntimeInspectorDb,
    pub lock: RuntimeInspectorLock,
}

#[derive(Debug, Serialize)]
pub struct RuntimeInspectorResponse {
    pub items: Vec<RuntimeInspectorItem>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

fn project_root(app: &AppHandle) -> Result<PathBuf, String> {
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
}

fn sidecar_base_url(app: &AppHandle) -> Result<String, String> {
    let state = app.state::<AppState>();
    let guard = state.sidecar.lock().map_err(|e| e.to_string())?;
    let handle = guard.as_ref().ok_or_else(|| "sidecar not started".to_string())?;
    Ok(format!("http://127.0.0.1:{}", handle.port))
}

fn parse_env_file(path: &Path) -> HashMap<String, String> {
    let mut out = HashMap::new();

    let Ok(content) = fs::read_to_string(path) else {
        return out;
    };

    for raw in content.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') || !line.contains('=') {
            continue;
        }

        let mut parts = line.splitn(2, '=');
        let key = parts.next().unwrap_or("").trim();
        let value = parts
            .next()
            .unwrap_or("")
            .trim()
            .trim_matches('"')
            .trim_matches('\'');
        if !key.is_empty() {
            out.insert(key.to_string(), value.to_string());
        }
    }

    out
}

fn cli_tool_from_command(cmd: &str) -> (String, String) {
    let low = cmd.trim().to_lowercase();
    if low.is_empty() {
        return ("codex".to_string(), "codex".to_string());
    }

    let tokens: Vec<&str> = low.split_whitespace().collect();
    for candidate in ["codex", "claude", "opencode", "gemini"] {
        if tokens.contains(&candidate) || low.starts_with(&format!("{candidate} ")) || low == candidate {
            return (candidate.to_string(), cmd.to_string());
        }
    }

    ("codex".to_string(), cmd.to_string())
}

fn build_legacy_payload(folder: &str, env: &HashMap<String, String>) -> Value {
    let aid = folder.to_string();
    let role = aid
        .split('-')
        .map(|part| {
            let mut chars = part.chars();
            match chars.next() {
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ");

    let provider = env
        .get("PROVIDER_TYPE")
        .cloned()
        .unwrap_or_else(|| "cli".to_string())
        .trim()
        .to_lowercase();
    let provider_is_cli = provider == "cli";
    let model = env.get("PROVIDER_MODEL").cloned().unwrap_or_default();
    let timeout = env
        .get("SUPERVISOR_CLI_TIMEOUT_SECONDS")
        .and_then(|value| value.trim().parse::<u64>().ok())
        .unwrap_or(1200);
    let cmd = env
        .get("SUPERVISOR_CLI_COMMAND")
        .or_else(|| env.get("AGENT_CLI_COMMAND"))
        .cloned()
        .unwrap_or_default();
    let (cli_tool, cli_command) = cli_tool_from_command(&cmd);

    let task_source_type = match env.get("TRACKER_TYPE").map(|value| value.trim().to_lowercase()) {
        Some(value) if value == "file" => "local".to_string(),
        Some(value) if ["linear", "local", "github"].contains(&value.as_str()) => value,
        _ => "linear".to_string(),
    };
    let task_source_is_linear = task_source_type == "linear";
    let task_source_is_local = task_source_type == "local";

    let mut payload = json!({
        "id": aid,
        "role": role,
        "provider": provider.clone(),
        "model": model.clone(),
        "timeout_seconds": timeout,
        "max_tasks_per_cycle": env.get("MAX_TASKS_PER_CYCLE").and_then(|value| value.trim().parse::<u64>().ok()).unwrap_or(1),
        "cooldown_minutes_on_failure": env.get("COOLDOWN_MINUTES_ON_FAILURE").and_then(|value| value.trim().parse::<u64>().ok()).unwrap_or(20),
        "task_source": {
            "type": task_source_type.clone(),
        },
        "runtime": {
            "working_dir": ".",
            "lock": format!("data/agents/{folder}/.run.lock"),
            "log": format!("data/agents/{folder}/{folder}.log"),
            "db": format!("data/agents/{folder}/state.db"),
            "runner_path": "runner.py",
            "python_bin": "/usr/bin/python3",
            "env": {
                "LINEAR_TEAM_NAME": env.get("LINEAR_TEAM_NAME").cloned().unwrap_or_else(|| "Fonyx".to_string()),
                "TARGET_REPO_DIR": env.get("TARGET_REPO_DIR").cloned().unwrap_or_else(|| ".".to_string()),
            },
        },
        "states": {
            "backlog": env.get("LINEAR_STATE_BACKLOG").cloned().unwrap_or_else(|| "Backlog".to_string()),
            "todo": env.get("LINEAR_STATE_TODO").cloned().unwrap_or_else(|| "Todo".to_string()),
            "analysis_todo": env.get("LINEAR_STATE_ANALYSIS_TODO").cloned().unwrap_or_else(|| "Analysis · Todo".to_string()),
            "analysis_in_progress": env.get("LINEAR_STATE_ANALYSIS_IN_PROGRESS").cloned().unwrap_or_else(|| "Analysis · In Progress".to_string()),
            "dev_in_progress": env.get("LINEAR_STATE_DEV_IN_PROGRESS").cloned().unwrap_or_else(|| "Dev · In Progress".to_string()),
            "review_in_progress": env.get("LINEAR_STATE_REVIEW_IN_PROGRESS").cloned().unwrap_or_else(|| "Review · In Review".to_string()),
            "qa_in_testing": env.get("LINEAR_STATE_QA_IN_PROGRESS").cloned().unwrap_or_else(|| "QA · In Testing".to_string()),
            "done": env.get("LINEAR_STATE_DONE").cloned().unwrap_or_else(|| "Done".to_string()),
        },
        "launchd": {
            "label_prefix": "com.agentctrl",
            "mode": "daemon",
            "keep_alive": true,
        }
    });

    if provider_is_cli {
        if let Some(obj) = payload.as_object_mut() {
            obj.insert("cli_tool".to_string(), Value::String(cli_tool));
            obj.insert("cli_command".to_string(), Value::String(cli_command));
        }
    }

    if let Some(obj) = payload.as_object_mut() {
        if let Some(task_source) = obj.get_mut("task_source").and_then(Value::as_object_mut) {
            if task_source_is_linear {
                task_source.insert(
                    "team".to_string(),
                    Value::String(env.get("LINEAR_TEAM_NAME").cloned().unwrap_or_else(|| "Fonyx".to_string())),
                );
            } else if task_source_is_local {
                task_source.insert(
                    "path".to_string(),
                    Value::String(
                        env.get("TASKS_DIR")
                            .cloned()
                            .unwrap_or_else(|| format!("data/agents/{folder}/tasks")),
                    ),
                );
            }
        }
    }

    payload
}

fn resolve_runtime_maps(app: &AppHandle) -> Result<(HashMap<String, String>, HashMap<String, String>), String> {
    let store = ControlPlaneStore::new(app).map_err(|e| e.to_string())?;
    let settings = store.get_settings().map_err(|e| e.to_string())?;
    let secrets = store.get_secrets(true).map_err(|e| e.to_string())?;
    Ok((settings, secrets))
}

fn pick_value(
    body_value: Option<String>,
    secrets: &HashMap<String, String>,
    settings: &HashMap<String, String>,
    key: &str,
    fallback: &str,
) -> String {
    body_value
        .filter(|value| !value.trim().is_empty())
        .or_else(|| secrets.get(key).cloned().filter(|value| !value.trim().is_empty()))
        .or_else(|| settings.get(key).cloned().filter(|value| !value.trim().is_empty()))
        .or_else(|| {
            std::env::var(key)
                .ok()
                .filter(|value| !value.trim().is_empty())
        })
        .unwrap_or_else(|| fallback.to_string())
}

async fn send_telegram_message(
    token: &str,
    chat_id: &str,
    message: &str,
    timeout: Duration,
) -> Result<(), String> {
    if token.trim().is_empty() || chat_id.trim().is_empty() {
        return Err("TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set".to_string());
    }

    let client = Client::builder()
        .timeout(timeout)
        .build()
        .map_err(|e| e.to_string())?;
    let response = client
        .post(format!("https://api.telegram.org/bot{token}/sendMessage"))
        .json(&json!({
            "chat_id": chat_id,
            "text": message,
        }))
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !response.status().is_success() {
        return Err(format!("telegram http {}", response.status()));
    }

    Ok(())
}

async fn send_action_notification(app: &AppHandle, message: &str) {
    let Ok((settings, secrets)) = resolve_runtime_maps(app) else {
        log::warn!("action notification skipped: runtime config unavailable");
        return;
    };

    let token = pick_value(None, &secrets, &settings, "TELEGRAM_BOT_TOKEN", "");
    let chat_id = pick_value(None, &secrets, &settings, "TELEGRAM_CHAT_ID", "");
    if token.trim().is_empty() || chat_id.trim().is_empty() {
        return;
    }

    if let Err(error) = send_telegram_message(&token, &chat_id, message, Duration::from_secs(8)).await {
        log::warn!("action notification failed: {error}");
    }
}

fn read_text_file(path: &Path) -> String {
    fs::read_to_string(path).unwrap_or_default()
}

fn prompt_files(app: &AppHandle) -> Result<Vec<PromptLibraryItem>, String> {
    let root = project_root(app)?;
    let mut items = Vec::new();
    for base in [root.join("engine").join("prompts"), root.join("reference")] {
        if !base.exists() {
            continue;
        }
        for entry in fs::read_dir(base).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            let path = entry.path();
            if path.extension().and_then(|ext| ext.to_str()) != Some("md") {
                continue;
            }
            items.push(PromptLibraryItem {
                name: path.file_name().and_then(|value| value.to_str()).unwrap_or("").to_string(),
                path: path.to_string_lossy().to_string(),
                content: read_text_file(&path),
            });
        }
    }
    items.sort_by(|left, right| left.name.cmp(&right.name));
    Ok(items)
}

#[tauri::command]
pub async fn api_request(
    app: AppHandle,
    request: ApiRequestInput,
) -> Result<Value, String> {
    let base = sidecar_base_url(&app)?;
    let method = request
        .method
        .trim()
        .parse::<reqwest::Method>()
        .map_err(|e| format!("invalid method: {e}"))?;
    let timeout = Duration::from_millis(request.timeout_ms.unwrap_or(15_000));
    let client = Client::builder()
        .timeout(timeout)
        .build()
        .map_err(|e| e.to_string())?;

    let mut req = client.request(method, format!("{base}{}", request.path));
    if let Some(body) = request.body {
        req = req.json(&body);
    }

    let response = req.send().await.map_err(|e| e.to_string())?;
    let status = response.status();
    let text = response.text().await.map_err(|e| e.to_string())?;

    if !status.is_success() {
        return Err(format!("http {status}: {text}"));
    }

    if text.trim().is_empty() {
        return Ok(json!({}));
    }

    serde_json::from_str(&text).map_err(|e| format!("invalid json response: {e}: {text}"))
}

#[tauri::command]
pub fn prompt_library(app: AppHandle) -> Result<PromptLibraryResponse, String> {
    Ok(PromptLibraryResponse {
        items: prompt_files(&app)?,
    })
}

fn read_runtime_inspector(app: &AppHandle) -> Result<Vec<RuntimeInspectorItem>, String> {
    let store = ControlPlaneStore::new(app).map_err(|e| e.to_string())?;
    let project_root = project_root(app).map_err(|e| e.to_string())?;
    let agents = store.list_agents().map_err(|e| e.to_string())?;
    let mut items = Vec::new();

    for agent in agents {
        let id = agent.get("id").and_then(Value::as_str).map(|value| value.to_string());
        let runtime = agent.get("runtime").and_then(Value::as_object);
        let db_path = runtime
            .and_then(|runtime| runtime.get("db"))
            .and_then(Value::as_str)
            .map(|value| value.to_string());
        let lock_path = runtime
            .and_then(|runtime| runtime.get("lock"))
            .and_then(Value::as_str)
            .map(|value| value.to_string());

        let db_path_resolved = db_path.as_ref().map(|path| {
            let path = Path::new(path);
            if path.is_absolute() {
                path.to_path_buf()
            } else {
                project_root.join(path)
            }
        });
        let lock_path_resolved = lock_path.as_ref().map(|path| {
            let path = Path::new(path);
            if path.is_absolute() {
                path.to_path_buf()
            } else {
                project_root.join(path)
            }
        });

        let mut db = RuntimeInspectorDb {
            exists: false,
            tables: HashMap::new(),
            last_events: Vec::new(),
            error: None,
        };

        if let Some(path) = db_path_resolved.as_ref() {
            if path.exists() {
                db.exists = true;
                match rusqlite::Connection::open(path) {
                    Ok(conn) => {
                        for table in ["runs", "handoffs", "cooldowns", "agent_events", "kv_store"] {
                            let count = conn
                                .query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| row.get::<_, i64>(0))
                                .ok()
                                .and_then(|value| u64::try_from(value).ok());
                            db.tables.insert(table.to_string(), count);
                        }
                        match conn.prepare(
                            "SELECT event_type, task_identifier, task_title, created_at FROM agent_events ORDER BY id DESC LIMIT 8",
                        ) {
                            Ok(mut stmt) => {
                                let rows = stmt.query_map([], |row| {
                                    Ok(RuntimeInspectorEvent {
                                        event_type: row.get::<_, Option<String>>(0).unwrap_or(None),
                                        task_identifier: row.get::<_, Option<String>>(1).unwrap_or(None),
                                        task_title: row.get::<_, Option<String>>(2).unwrap_or(None),
                                        created_at: row.get::<_, Option<String>>(3).unwrap_or(None),
                                    })
                                });
                                if let Ok(rows) = rows {
                                    for row in rows.flatten() {
                                        db.last_events.push(row);
                                    }
                                }
                            }
                            Err(err) => {
                                db.error = Some(err.to_string());
                            }
                        }
                    }
                    Err(err) => {
                        db.error = Some(err.to_string());
                    }
                }
            }
        }

        let lock = RuntimeInspectorLock {
            exists: lock_path_resolved.as_ref().map(|path| path.exists()).unwrap_or(false),
            content: lock_path_resolved.as_ref().and_then(|path| {
                if path.exists() {
                    Some(read_text_file(path).chars().take(2000).collect())
                } else {
                    None
                }
            }),
        };

        items.push(RuntimeInspectorItem {
            id,
            db_path,
            lock_path,
            db,
            lock,
        });
    }

    Ok(items)
}

#[tauri::command]
pub fn runtime_inspector(app: AppHandle) -> Result<RuntimeInspectorResponse, String> {
    Ok(RuntimeInspectorResponse {
        items: read_runtime_inspector(&app)?,
        error: None,
    })
}

#[tauri::command]
pub async fn improve_prompt(
    app: AppHandle,
    prompt: String,
    model: Option<String>,
    improve_instruction: Option<String>,
    openrouter_api_key: Option<String>,
    site_url: Option<String>,
    site_name: Option<String>,
) -> Result<ImprovePromptResponse, String> {
    let prompt_text = prompt.trim().to_string();
    if prompt_text.is_empty() {
        return Err("prompt is required".to_string());
    }

    let (settings, secrets) = resolve_runtime_maps(&app)?;
    let api_key = pick_value(openrouter_api_key, &secrets, &settings, "OPENROUTER_API_KEY", "");
    if api_key.trim().is_empty() {
        return Err("OPENROUTER_API_KEY not set".to_string());
    }

    let request_model = model
        .unwrap_or_else(|| "openrouter/auto".to_string())
        .trim()
        .to_string();
    let instruction = improve_instruction
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| {
            "Improve the following system/developer prompt for autonomous coding agents. Keep intent unchanged, make it clearer, more testable, and robust for non-interactive execution. Return only improved prompt text.".to_string()
        });
    let site_url = site_url
        .filter(|value| !value.trim().is_empty())
        .or_else(|| settings.get("OPENROUTER_SITE_URL").cloned().filter(|value| !value.trim().is_empty()))
        .unwrap_or_else(|| "http://localhost:8080".to_string());
    let site_name = site_name
        .filter(|value| !value.trim().is_empty())
        .or_else(|| settings.get("OPENROUTER_SITE_NAME").cloned().filter(|value| !value.trim().is_empty()))
        .unwrap_or_else(|| "Agent Control".to_string());

    let client = Client::builder()
        .timeout(Duration::from_secs(45))
        .build()
        .map_err(|e| e.to_string())?;
    let response = client
        .post("https://openrouter.ai/api/v1/chat/completions")
        .header("Authorization", format!("Bearer {api_key}"))
        .header("HTTP-Referer", site_url)
        .header("X-OpenRouter-Title", site_name)
        .json(&json!({
            "model": request_model,
            "messages": [
                { "role": "system", "content": instruction },
                { "role": "user", "content": prompt_text },
            ]
        }))
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?;

    let parsed: OpenRouterResponse = response.json().await.map_err(|e| e.to_string())?;
    let improved_prompt = parsed
        .choices
        .first()
        .and_then(|choice| choice.message.content.clone())
        .unwrap_or_default()
        .trim()
        .to_string();

    let response = ImprovePromptResponse {
        ok: true,
        improved_prompt,
        model: request_model.clone(),
    };

    let notification = format!("Prompt improved with {request_model}");
    send_action_notification(&app, &notification).await;

    Ok(response)
}

#[tauri::command]
pub async fn test_notification(
    app: AppHandle,
    message: Option<String>,
    telegram_bot_token: Option<String>,
    telegram_chat_id: Option<String>,
) -> Result<Value, String> {
    let (settings, secrets) = resolve_runtime_maps(&app)?;
    let token = pick_value(
        telegram_bot_token,
        &secrets,
        &settings,
        "TELEGRAM_BOT_TOKEN",
        "",
    );
    let chat_id = pick_value(
        telegram_chat_id,
        &secrets,
        &settings,
        "TELEGRAM_CHAT_ID",
        "",
    );
    if token.trim().is_empty() || chat_id.trim().is_empty() {
        return Err("TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set".to_string());
    }

    let text = message
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "Agent Control notification test".to_string());
    send_telegram_message(&token, &chat_id, &text, Duration::from_secs(8)).await?;
    Ok(json!({ "ok": true }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_cli_tool_from_known_command() {
        assert_eq!(
            cli_tool_from_command("claude --version"),
            ("claude".to_string(), "claude --version".to_string())
        );
        assert_eq!(
            cli_tool_from_command("gemini"),
            ("gemini".to_string(), "gemini".to_string())
        );
        assert_eq!(
            cli_tool_from_command("custom-command --flag"),
            ("codex".to_string(), "custom-command --flag".to_string())
        );
    }

    #[test]
    fn picks_config_values_in_precedence_order() {
        let mut secrets = HashMap::new();
        secrets.insert("TOKEN".to_string(), "secret".to_string());

        let mut settings = HashMap::new();
        settings.insert("TOKEN".to_string(), "setting".to_string());

        assert_eq!(
            pick_value(Some("body".to_string()), &secrets, &settings, "TOKEN", "fallback"),
            "body"
        );
        assert_eq!(
            pick_value(None, &secrets, &settings, "TOKEN", "fallback"),
            "secret"
        );
        assert_eq!(
            pick_value(None, &HashMap::new(), &settings, "TOKEN", "fallback"),
            "setting"
        );
        assert_eq!(
            pick_value(None, &HashMap::new(), &HashMap::new(), "TOKEN", "fallback"),
            "fallback"
        );
    }

    #[test]
    fn builds_legacy_payload_with_cli_and_local_task_source_contract() {
        let mut env = HashMap::new();
        env.insert("PROVIDER_TYPE".to_string(), "cli".to_string());
        env.insert("PROVIDER_MODEL".to_string(), "gpt-5.5".to_string());
        env.insert("SUPERVISOR_CLI_COMMAND".to_string(), "claude --print".to_string());
        env.insert("TRACKER_TYPE".to_string(), "file".to_string());
        env.insert("TASKS_DIR".to_string(), "data/tasks".to_string());
        env.insert("LINEAR_TEAM_NAME".to_string(), "Fonyx".to_string());
        env.insert("TARGET_REPO_DIR".to_string(), "/workspace/agent-ctrl".to_string());
        env.insert("LINEAR_STATE_BACKLOG".to_string(), "Backlog".to_string());
        env.insert("LINEAR_STATE_TODO".to_string(), "Todo".to_string());
        env.insert(
            "LINEAR_STATE_ANALYSIS_TODO".to_string(),
            "Analysis · Todo".to_string(),
        );
        env.insert(
            "LINEAR_STATE_ANALYSIS_IN_PROGRESS".to_string(),
            "Analysis · In Progress".to_string(),
        );
        env.insert(
            "LINEAR_STATE_DEV_IN_PROGRESS".to_string(),
            "Dev · In Progress".to_string(),
        );
        env.insert(
            "LINEAR_STATE_REVIEW_IN_PROGRESS".to_string(),
            "Review · In Review".to_string(),
        );
        env.insert(
            "LINEAR_STATE_QA_IN_PROGRESS".to_string(),
            "QA · In Testing".to_string(),
        );
        env.insert("LINEAR_STATE_DONE".to_string(), "Done".to_string());

        let payload = build_legacy_payload("alpha-agent", &env);

        assert_eq!(payload["id"], "alpha-agent");
        assert_eq!(payload["provider"], "cli");
        assert_eq!(payload["model"], "gpt-5.5");
        assert_eq!(payload["cli_tool"], "claude");
        assert_eq!(payload["cli_command"], "claude --print");
        assert_eq!(payload["task_source"]["type"], "local");
        assert_eq!(payload["task_source"]["path"], "data/tasks");
        assert_eq!(payload["runtime"]["env"]["TARGET_REPO_DIR"], "/workspace/agent-ctrl");
        assert_eq!(payload["states"]["qa_in_testing"], "QA · In Testing");
    }
}
