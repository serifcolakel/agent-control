use crate::control_plane::ControlPlaneStore;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::AppHandle;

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
pub struct ImprovePromptResponse {
    pub ok: bool,
    pub improved_prompt: String,
    pub model: String,
}

#[derive(Debug, Serialize)]
pub struct LinearIssueState {
    pub name: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct LinearIssueResponse {
    pub id: Option<String>,
    pub title: Option<String>,
    pub description: Option<String>,
    pub state: Option<LinearIssueState>,
    pub priority: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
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

fn prompt_search_roots(root: &Path) -> [PathBuf; 2] {
    [root.join("engine").join("prompts"), root.join("references")]
}

fn prompt_files(app: &AppHandle) -> Result<Vec<PromptLibraryItem>, String> {
    let _ = app;
    let root = crate::resolve_project_root()?;
    let mut items = Vec::new();
    for base in prompt_search_roots(&root) {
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
pub fn prompt_library(app: AppHandle) -> Result<PromptLibraryResponse, String> {
    Ok(PromptLibraryResponse {
        items: prompt_files(&app)?,
    })
}

fn read_runtime_inspector(app: &AppHandle) -> Result<Vec<RuntimeInspectorItem>, String> {
    let store = ControlPlaneStore::new(app).map_err(|e| e.to_string())?;
    let project_root = crate::resolve_project_root()?;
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
pub async fn linear_issue(app: AppHandle, id: String) -> Result<LinearIssueResponse, String> {
    let issue_id = id.trim();
    if issue_id.is_empty() {
        return Ok(LinearIssueResponse {
            id: None,
            title: None,
            description: None,
            state: None,
            priority: None,
            error: Some("NotFound".to_string()),
        });
    }

    let issue_number = issue_id
        .chars()
        .filter(char::is_ascii_digit)
        .collect::<String>()
        .parse::<u64>()
        .unwrap_or(0);
    if issue_number == 0 {
        return Ok(LinearIssueResponse {
            id: None,
            title: None,
            description: None,
            state: None,
            priority: None,
            error: Some("NotFound".to_string()),
        });
    }

    let (settings, secrets) = resolve_runtime_maps(&app)?;
    let api_key = pick_value(None, &secrets, &settings, "LINEAR_API_KEY", "");
    if api_key.trim().is_empty() {
        return Ok(LinearIssueResponse {
            id: None,
            title: None,
            description: None,
            state: None,
            priority: None,
            error: Some("NoKey".to_string()),
        });
    }

    let client = Client::builder()
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(|e| e.to_string())?;

    let response = client
        .post("https://api.linear.app/graphql")
        .header("Authorization", api_key)
        .json(&json!({
            "query": format!("{{ issues(filter: {{ number: {{ eq: {issue_number} }} }}) {{ nodes {{ id title description state {{ name }} priority }} }} }}")
        }))
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !response.status().is_success() {
        return Ok(LinearIssueResponse {
            id: None,
            title: None,
            description: None,
            state: None,
            priority: None,
            error: Some(format!("HTTP {}", response.status())),
        });
    }

    let payload: Value = response.json().await.map_err(|e| e.to_string())?;
    let node = payload
        .get("data")
        .and_then(|value| value.get("issues"))
        .and_then(|value| value.get("nodes"))
        .and_then(Value::as_array)
        .and_then(|nodes| nodes.first());

    let Some(node) = node else {
        return Ok(LinearIssueResponse {
            id: None,
            title: None,
            description: None,
            state: None,
            priority: None,
            error: Some("NotFound".to_string()),
        });
    };

    Ok(LinearIssueResponse {
        id: node.get("id").and_then(Value::as_str).map(ToString::to_string),
        title: node.get("title").and_then(Value::as_str).map(ToString::to_string),
        description: node
            .get("description")
            .and_then(Value::as_str)
            .map(ToString::to_string),
        state: Some(LinearIssueState {
            name: node
                .get("state")
                .and_then(|value| value.get("name"))
                .and_then(Value::as_str)
                .map(ToString::to_string),
        }),
        priority: node.get("priority").and_then(Value::as_i64),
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
    use std::path::Path;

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
    fn prompt_search_roots_include_references_folder() {
        let roots = prompt_search_roots(Path::new("/tmp/agent-ctrl"));
        assert_eq!(roots[0], Path::new("/tmp/agent-ctrl/engine/prompts"));
        assert_eq!(roots[1], Path::new("/tmp/agent-ctrl/references"));
    }
}
