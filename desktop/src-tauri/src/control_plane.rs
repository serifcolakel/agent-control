use anyhow::{anyhow, Context, Result};
use crate::task_clients::create_task_client;
use rusqlite::{params, Connection};
use serde::Serialize;
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::AppHandle;

const DEFAULT_LEGACY_FOLDERS: &[&str] = &[
    "po-analysis",
    "dev",
    "agent-office",
    "review",
    "reviewer-agent",
    "tester-agent",
];

#[derive(Debug, Serialize)]
pub struct ItemsResponse {
    pub items: HashMap<String, String>,
}

#[derive(Debug, Serialize)]
pub struct AgentsResponse {
    pub items: Vec<Value>,
}

#[derive(Debug, Serialize)]
pub struct AgentPromptResponse {
    pub id: String,
    pub prompt: String,
}

#[derive(Debug, Serialize)]
pub struct AgentUpsertResponse {
    pub ok: bool,
    pub agent: Value,
}

#[derive(Debug, Serialize)]
pub struct AgentDeleteResponse {
    pub ok: bool,
    pub agent: Value,
}

#[derive(Debug, Serialize)]
pub struct UpdateResponse {
    pub ok: bool,
    pub items: HashMap<String, String>,
}

#[derive(Debug, Serialize)]
pub struct OkResponse {
    pub ok: bool,
}

#[derive(Debug, Serialize)]
pub struct TaskItem {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub status: Option<String>,
    pub state: Option<String>,
    pub priority: Option<i64>,
    pub url: Option<String>,
    pub assignee: Option<String>,
    pub labels: Vec<String>,
    pub path: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct TasksResponse {
    pub source: String,
    pub items: Vec<TaskItem>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct FsDirEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
}

#[derive(Debug, Serialize)]
pub struct FsDirsResponse {
    pub path: String,
    pub root: String,
    pub parent: Option<String>,
    pub items: Vec<FsDirEntry>,
}

#[derive(Debug, Clone, Serialize)]
pub struct LegacyImportItem {
    pub folder: String,
    pub agent_id: String,
}

#[derive(Debug, Clone, Serialize)]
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

fn db_path(project_root: &Path) -> PathBuf {
    project_root.join("engine").join("data").join("agentctrl.db")
}

fn prompt_path(project_root: &Path, agent_id: &str) -> PathBuf {
    project_root
        .join("engine")
        .join("prompts")
        .join(format!("{agent_id}.md"))
}

fn ensure_parent(path: &Path) -> Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    Ok(())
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

fn slug(value: &str) -> String {
    let mut out = String::new();
    let mut dash = false;

    for ch in value.trim().to_lowercase().chars() {
        let keep = ch.is_ascii_lowercase() || ch.is_ascii_digit() || matches!(ch, '.' | '_' | '-');
        if keep {
            out.push(ch);
            dash = false;
            continue;
        }
        if !dash {
            out.push('-');
            dash = true;
        }
    }

    let out = out.trim_matches('-').to_string();
    if out.trim().is_empty() {
        "agent".to_string()
    } else {
        out
    }
}

fn default_cli_command(cli_tool: &str, model: &str) -> String {
    let model_arg = if model.trim().is_empty() {
        String::new()
    } else {
        format!("-m {}", model.trim())
    };

    match cli_tool {
        "opencode" => r#""opencode" run "$(/bin/cat "{prompt_file}")" --pure --dangerously-skip-permissions"#.to_string(),
        "claude" => format!(
            r#""claude" --print {model_arg} --dangerously-skip-permissions "$(/bin/cat "{{prompt_file}}")""#
        )
        .replace("  ", " ")
        .trim()
        .to_string(),
        "gemini" => format!(r#""gemini" {model_arg} -p "$(cat {{prompt_file}})""#)
            .replace("  ", " ")
            .trim()
            .to_string(),
        _ => {
            let fallback_model = if model_arg.is_empty() {
                "-m {model}".to_string()
            } else {
                model_arg
            };
            format!(
                r#"/bin/cat "{{prompt_file}}" | "codex" exec {fallback_model} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -"#
            )
        }
    }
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

fn resolve_cli_fields(cli_tool: &str, command: &str) -> (String, String) {
    let (detected_cli_tool, normalized_cli_command) = cli_tool_from_command(command);
    let effective_cli_tool = if cli_tool.trim().is_empty() {
        detected_cli_tool
    } else {
        cli_tool.trim().to_lowercase()
    };
    (effective_cli_tool, normalized_cli_command)
}

fn merged_tracker_states(agent: &Value) -> HashMap<String, String> {
    let mut states = HashMap::new();
    if let Some(obj) = agent.get("states").and_then(Value::as_object) {
        for (k, v) in obj {
            if let Some(s) = v.as_str() {
                let trimmed = s.trim();
                if !trimmed.is_empty() {
                    states.insert(k.clone(), trimmed.to_string());
                }
            }
        }
    }

    let task_states = agent
        .get("task_source")
        .and_then(Value::as_object)
        .and_then(|obj| obj.get("states"))
        .and_then(Value::as_object);

    if let Some(task_states) = task_states {
        if !states.contains_key("trigger") {
            if let Some(trigger) = task_states.get("trigger") {
                if let Some(items) = trigger.as_array() {
                    let joined = items
                        .iter()
                        .filter_map(Value::as_str)
                        .map(str::trim)
                        .filter(|item| !item.is_empty())
                        .collect::<Vec<_>>()
                        .join(",");
                    if !joined.is_empty() {
                        states.insert("trigger".to_string(), joined);
                    }
                } else if let Some(value) = trigger.as_str() {
                    let trimmed = value.trim();
                    if !trimmed.is_empty() {
                        states.insert("trigger".to_string(), trimmed.to_string());
                    }
                }
            }
        }

        if !states.contains_key("in_progress_label") {
            if let Some(value) = task_states.get("in_progress").and_then(Value::as_str) {
                let trimmed = value.trim();
                if !trimmed.is_empty() {
                    states.insert("in_progress_label".to_string(), trimmed.to_string());
                }
            }
        }

        if !states.contains_key("next_label") {
            if let Some(value) = task_states.get("next_state").and_then(Value::as_str) {
                let trimmed = value.trim();
                if !trimmed.is_empty() {
                    states.insert("next_label".to_string(), trimmed.to_string());
                }
            }
        }

        if !states.contains_key("done_label") {
            if let Some(value) = task_states.get("done_label").and_then(Value::as_str) {
                let trimmed = value.trim();
                if !trimmed.is_empty() {
                    states.insert("done_label".to_string(), trimmed.to_string());
                }
            }
        }
    }

    states
}

fn object_mut(value: &mut Value) -> &mut Map<String, Value> {
    if !value.is_object() {
        *value = Value::Object(Map::new());
    }
    value.as_object_mut().expect("object just created")
}

fn as_string(value: Option<&Value>) -> Option<String> {
    value.and_then(Value::as_str).map(|v| v.to_string())
}

fn as_bool(value: Option<&Value>) -> Option<bool> {
    value.and_then(Value::as_bool)
}

fn as_i64(value: Option<&Value>) -> Option<i64> {
    value.and_then(Value::as_i64)
}

fn mask_secret(value: &str) -> String {
    let len = value.chars().count();
    "*".repeat(len.clamp(4, 12))
}

pub struct ControlPlaneStore {
    project_root: PathBuf,
    db_path: PathBuf,
}

impl ControlPlaneStore {
    pub fn new(_app: &AppHandle) -> Result<Self> {
        let project_root = crate::resolve_project_root().map_err(|e| anyhow!(e))?;
        let db_path = db_path(&project_root);
        ensure_parent(&db_path)?;
        ensure_parent(&prompt_path(&project_root, "placeholder"))?;
        let store = Self {
            project_root,
            db_path,
        };
        store.init_db()?;
        store.migrate_from_registry_if_needed()?;
        store.normalize_runtime_shape()?;
        Ok(store)
    }

    fn conn(&self) -> Result<Connection> {
        Connection::open(&self.db_path).context("open control plane database")
    }

    fn init_db(&self) -> Result<()> {
        let conn = self.conn()?;
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS agents (
                id TEXT PRIMARY KEY,
                config_json TEXT NOT NULL,
                prompt TEXT NOT NULL DEFAULT '',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS secrets (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
            "#,
        )?;
        Ok(())
    }

    fn load_registry(&self) -> Result<Value> {
        let registry_path = self.project_root.join("registry.json");
        if !registry_path.exists() {
            return Ok(json!({"version": "1.0", "shared": {}, "agents": []}));
        }
        let content = fs::read_to_string(&registry_path)?;
        let parsed = serde_json::from_str(&content)?;
        Ok(parsed)
    }

    fn save_registry(&self, data: &Value) -> Result<()> {
        let registry_path = self.project_root.join("registry.json");
        let content = serde_json::to_string_pretty(data)?;
        fs::write(registry_path, content)?;
        Ok(())
    }

    fn sync_registry_from_db(&self) -> Result<()> {
        let mut data = self
            .load_registry()
            .unwrap_or_else(|_| json!({"version": "1.0", "shared": {}, "agents": []}));
        data["agents"] = Value::Array(self.list_agents()?);
        if !data.get("shared").is_some_and(Value::is_object) {
            data["shared"] = json!({});
        }
        self.save_registry(&data)
    }

    fn migrate_from_registry_if_needed(&self) -> Result<()> {
        let conn = self.conn()?;
        let already = conn
            .query_row(
                "SELECT value FROM meta WHERE key='migrated_from_registry'",
                [],
                |row| row.get::<_, String>(0),
            )
            .ok()
            .map(|value| value == "1")
            .unwrap_or(false);
        let existing: i64 = conn.query_row("SELECT COUNT(*) FROM agents", [], |row| row.get(0))?;
        if already || existing > 0 {
            return Ok(());
        }

        let data = self.load_registry()?;
        let agents = data
            .get("agents")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        for item in agents {
            if let Some(obj) = item.as_object() {
                let aid = slug(obj.get("id").and_then(Value::as_str).unwrap_or("agent"));
                let prompt = obj
                    .get("instruction")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                conn.execute(
                    "INSERT OR REPLACE INTO agents (id, config_json, prompt, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)",
                    params![aid, serde_json::to_string(&item)?, prompt],
                )?;
            }
        }
        conn.execute(
            "INSERT OR REPLACE INTO meta(key, value) VALUES('migrated_from_registry', '1')",
            [],
        )?;
        self.sync_registry_from_db()?;
        Ok(())
    }

    fn normalize_runtime_shape(&self) -> Result<()> {
        let conn = self.conn()?;
        let mut stmt = conn.prepare("SELECT id, config_json, prompt FROM agents")?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
            ))
        })?;

        let mut updates: Vec<(String, String, String)> = Vec::new();
        for row in rows {
            let (agent_id, raw, prompt) = row?;
            let mut parsed = match serde_json::from_str::<Value>(&raw) {
                Ok(value) => value,
                Err(_) => continue,
            };
            let Some(obj) = parsed.as_object_mut() else {
                continue;
            };
            let runtime_obj = object_mut(obj.entry("runtime".to_string()).or_insert(json!({})));
            let mut changed = false;
            if runtime_obj
                .get("type")
                .and_then(Value::as_str)
                .map(|value| value != "rust")
                .unwrap_or(true)
            {
                runtime_obj.insert("type".to_string(), Value::String("rust".to_string()));
                changed = true;
            }
            if runtime_obj.remove("python_bin").is_some() {
                changed = true;
            }
            if runtime_obj.remove("runner_path").is_some() {
                changed = true;
            }
            if changed {
                updates.push((agent_id, serde_json::to_string(&parsed)?, prompt));
            }
        }

        if updates.is_empty() {
            return Ok(());
        }

        for (agent_id, config_json, prompt) in updates {
            conn.execute(
                "UPDATE agents SET config_json = ?, prompt = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                params![config_json, prompt, agent_id],
            )?;
        }
        self.sync_registry_from_db()?;
        Ok(())
    }

    fn default_agent(&self, agent_id: &str) -> Value {
        let aid = slug(agent_id);
        json!({
            "id": aid,
            "role": aid.to_uppercase(),
            "emoji": "🤖",
            "color": "#6366f1",
            "enabled": true,
            "type": "developer",
            "provider": "cli",
            "model": "",
            "instruction": "",
            "timeout_seconds": 1200,
            "max_tasks_per_cycle": 1,
            "cooldown_minutes_on_failure": 20,
            "skills": [],
            "task_source": {},
            "states": {},
            "runtime": {
                "type": "rust",
                "working_dir": ".",
                "lock": format!("data/agents/{aid}/.run.lock"),
                "log": format!("data/agents/{aid}/{aid}.log"),
                "db": format!("data/agents/{aid}/state.db"),
                "plist": format!("~/Library/LaunchAgents/com.agentctrl.{aid}.plist"),
            },
            "rooms": {
                "working": "Workspace",
                "idle": "Lobby",
                "waiting": "Queue"
            },
            "launchd": {
                "label_prefix": "com.agentctrl",
                "mode": "daemon",
                "keep_alive": true
            }
        })
    }

    pub fn get_settings(&self) -> Result<HashMap<String, String>> {
        let conn = self.conn()?;
        let mut stmt = conn.prepare("SELECT key, value FROM settings ORDER BY key")?;
        let rows = stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))?;
        let mut out = HashMap::new();
        for row in rows {
            let (key, value) = row?;
            out.insert(key, value);
        }
        Ok(out)
    }

    pub fn set_settings(&self, items: &HashMap<String, String>) -> Result<HashMap<String, String>> {
        let conn = self.conn()?;
        for (key, value) in items {
            conn.execute(
                "INSERT OR REPLACE INTO settings(key, value, updated_at) VALUES(?, ?, CURRENT_TIMESTAMP)",
                params![key, value],
            )?;
        }
        self.get_settings()
    }

    pub fn get_secrets(&self, reveal: bool) -> Result<HashMap<String, String>> {
        let conn = self.conn()?;
        let mut stmt = conn.prepare("SELECT key, value FROM secrets ORDER BY key")?;
        let rows = stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))?;
        let mut out = HashMap::new();
        for row in rows {
            let (key, value) = row?;
            out.insert(key, if reveal { value.clone() } else { mask_secret(&value) });
        }
        Ok(out)
    }

    pub fn set_secrets(&self, items: &HashMap<String, String>) -> Result<()> {
        let conn = self.conn()?;
        for (key, value) in items {
            conn.execute(
                "INSERT OR REPLACE INTO secrets(key, value, updated_at) VALUES(?, ?, CURRENT_TIMESTAMP)",
                params![key, value],
            )?;
        }
        Ok(())
    }

    pub fn list_agents(&self) -> Result<Vec<Value>> {
        let conn = self.conn()?;
        let mut stmt = conn.prepare("SELECT config_json FROM agents ORDER BY id")?;
        let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
        let mut out = Vec::new();
        for row in rows {
            let raw = row?;
            if let Ok(parsed) = serde_json::from_str::<Value>(&raw) {
                out.push(parsed);
            }
        }
        Ok(out)
    }

    fn find_agent_value(&self, agent_id: &str) -> Result<Option<Value>> {
        let conn = self.conn()?;
        let mut stmt = conn.prepare("SELECT config_json FROM agents WHERE lower(id)=lower(?)")?;
        let row = stmt.query_row(params![agent_id], |row| row.get::<_, String>(0));
        match row {
            Ok(raw) => Ok(serde_json::from_str::<Value>(&raw).ok()),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(err) => Err(err.into()),
        }
    }

    fn store_agent(&self, agent_id: &str, value: &Value) -> Result<()> {
        let conn = self.conn()?;
        let prompt = conn
            .query_row(
                "SELECT prompt FROM agents WHERE lower(id)=lower(?)",
                params![agent_id],
                |row| row.get::<_, String>(0),
            )
            .ok()
            .unwrap_or_default();
        conn.execute(
            "INSERT OR REPLACE INTO agents (id, config_json, prompt, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)",
            params![agent_id, serde_json::to_string(value)?, prompt],
        )?;
        self.sync_registry_from_db()?;
        Ok(())
    }

    pub fn get_agent_prompt(&self, agent_id: &str) -> Result<String> {
        let conn = self.conn()?;
        let prompt = conn
            .query_row(
                "SELECT prompt FROM agents WHERE lower(id)=lower(?)",
                params![agent_id],
                |row| row.get::<_, String>(0),
            )
            .ok()
            .unwrap_or_default();
        if !prompt.is_empty() {
            return Ok(prompt);
        }
        let path = prompt_path(&self.project_root, &slug(agent_id));
        if path.exists() {
            return Ok(fs::read_to_string(path)?);
        }
        Err(anyhow!("Agent not found"))
    }

    pub fn set_agent_prompt(&self, agent_id: &str, prompt: &str) -> Result<()> {
        let aid = slug(agent_id);
        let conn = self.conn()?;
        let exists = conn.query_row(
            "SELECT 1 FROM agents WHERE lower(id)=lower(?)",
            params![aid],
            |_| Ok(()),
        );
        if let Err(rusqlite::Error::QueryReturnedNoRows) = exists {
            return Err(anyhow!("Agent not found"));
        }
        conn.execute(
            "UPDATE agents SET prompt=?, updated_at=CURRENT_TIMESTAMP WHERE lower(id)=lower(?)",
            params![prompt, aid],
        )?;
        let path = prompt_path(&self.project_root, &aid);
        ensure_parent(&path)?;
        fs::write(path, prompt)?;
        Ok(())
    }

    pub fn delete_agent(&self, agent_id: &str) -> Result<Value> {
        let aid = slug(agent_id);
        let conn = self.conn()?;
        conn.execute("DELETE FROM agents WHERE lower(id)=lower(?)", params![aid])?;
        let path = prompt_path(&self.project_root, &aid);
        if path.exists() {
            let _ = fs::remove_file(path);
        }
        self.sync_registry_from_db()?;
        Ok(json!({"ok": true, "id": aid}))
    }

    pub fn upsert_agent(&self, payload: &Value) -> Result<Value> {
        let payload_obj = payload
            .as_object()
            .ok_or_else(|| anyhow!("payload must be an object"))?;
        let raw_id = as_string(payload_obj.get("id")).ok_or_else(|| anyhow!("id is required"))?;
        let aid = slug(&raw_id);
        let mut current = self
            .find_agent_value(&aid)?
            .unwrap_or_else(|| self.default_agent(&aid));
        let current_obj = object_mut(&mut current);

        let role = as_string(payload_obj.get("role"))
            .or_else(|| as_string(current_obj.get("role")))
            .unwrap_or_else(|| aid.to_uppercase());
        current_obj.insert("id".to_string(), Value::String(aid.clone()));
        current_obj.insert("role".to_string(), Value::String(role));

        for key in ["emoji", "color", "model", "instruction"] {
            if let Some(value) = as_string(payload_obj.get(key)) {
                current_obj.insert(key.to_string(), Value::String(value));
            } else if key == "instruction" && payload_obj.contains_key("prompt") {
                if let Some(value) = as_string(payload_obj.get("prompt")) {
                    current_obj.insert(key.to_string(), Value::String(value));
                }
            }
        }

        if let Some(enabled) = as_bool(payload_obj.get("enabled")) {
            current_obj.insert("enabled".to_string(), Value::Bool(enabled));
        }
        if let Some(agent_type) = as_string(payload_obj.get("type")) {
            current_obj.insert("type".to_string(), Value::String(agent_type));
        }
        for key in ["timeout_seconds", "max_tasks_per_cycle", "cooldown_minutes_on_failure"] {
            if let Some(value) = as_i64(payload_obj.get(key)) {
                current_obj.insert(key.to_string(), Value::Number(value.into()));
            }
        }
        if let Some(skills) = payload_obj.get("skills").and_then(Value::as_array) {
            current_obj.insert("skills".to_string(), Value::Array(skills.clone()));
        }

        let default_runtime = self
            .default_agent(&aid)
            .get("runtime")
            .cloned()
            .unwrap_or_else(|| json!({}));
        let runtime_value = current_obj
            .entry("runtime".to_string())
            .or_insert(default_runtime);
        let runtime_obj = object_mut(runtime_value);
        if let Some(runtime_payload) = payload_obj.get("runtime").and_then(Value::as_object) {
            for (key, value) in runtime_payload {
                runtime_obj.insert(key.clone(), value.clone());
            }
        }
        runtime_obj.insert("type".to_string(), Value::String("rust".to_string()));
        runtime_obj.remove("python_bin");
        runtime_obj.remove("runner_path");
        let working_dir = as_string(runtime_obj.get("working_dir")).unwrap_or_else(|| ".".to_string());
        let env_value = runtime_obj
            .entry("env".to_string())
            .or_insert_with(|| json!({}));
        let env_obj = object_mut(env_value);
        if let Some(runtime_payload) = payload_obj.get("runtime").and_then(Value::as_object) {
            if let Some(env_payload) = runtime_payload.get("env").and_then(Value::as_object) {
                for (key, value) in env_payload {
                    env_obj.insert(key.clone(), value.clone());
                }
            }
        }
        if env_obj
            .get("TARGET_REPO_DIR")
            .and_then(Value::as_str)
            .map(|value| value.trim().is_empty())
            .unwrap_or(true)
        {
            env_obj.insert("TARGET_REPO_DIR".to_string(), Value::String(working_dir.clone()));
        }

        let default_task_source = self
            .default_agent(&aid)
            .get("task_source")
            .cloned()
            .unwrap_or_else(|| json!({}));
        let task_source_value = current_obj
            .entry("task_source".to_string())
            .or_insert(default_task_source);
        let task_source_obj = object_mut(task_source_value);
        if let Some(task_source_payload) = payload_obj.get("task_source").and_then(Value::as_object) {
            for (key, value) in task_source_payload {
                task_source_obj.insert(key.clone(), value.clone());
            }
        }
        let ttype = as_string(task_source_obj.get("type")).unwrap_or_else(|| "local".to_string());
        if !matches!(ttype.as_str(), "linear" | "local" | "github") {
            return Err(anyhow!("task_source.type must be one of ['github', 'linear', 'local']"));
        }
        task_source_obj.insert("type".to_string(), Value::String(ttype));

        let default_rooms = self
            .default_agent(&aid)
            .get("rooms")
            .cloned()
            .unwrap_or_else(|| json!({}));
        let rooms_value = current_obj
            .entry("rooms".to_string())
            .or_insert(default_rooms);
        let rooms_obj = object_mut(rooms_value);
        if let Some(rooms_payload) = payload_obj.get("rooms").and_then(Value::as_object) {
            for (key, value) in rooms_payload {
                rooms_obj.insert(key.clone(), value.clone());
            }
        }

        let default_launchd = self
            .default_agent(&aid)
            .get("launchd")
            .cloned()
            .unwrap_or_else(|| json!({}));
        let launchd_value = current_obj
            .entry("launchd".to_string())
            .or_insert(default_launchd);
        let launchd_obj = object_mut(launchd_value);
        if let Some(launchd_payload) = payload_obj.get("launchd").and_then(Value::as_object) {
            for (key, value) in launchd_payload {
                launchd_obj.insert(key.clone(), value.clone());
            }
        }

        let provider = as_string(payload_obj.get("provider"))
            .or_else(|| as_string(current_obj.get("provider")))
            .unwrap_or_else(|| "cli".to_string())
            .trim()
            .to_lowercase();
        let cli_tool = as_string(payload_obj.get("cli_tool"))
            .unwrap_or_default()
            .trim()
            .to_lowercase();
        let model_value = as_string(payload_obj.get("model"));
        match provider.as_str() {
            "cli" => {
                let valid_tool = if cli_tool.is_empty() { "codex" } else { cli_tool.as_str() };
                if !["codex", "claude", "opencode", "gemini"].contains(&valid_tool) {
                    return Err(anyhow!(
                        "cli_tool must be one of ['claude', 'codex', 'gemini', 'opencode']"
                    ));
                }
                let command = as_string(payload_obj.get("cli_command"))
                    .filter(|value| !value.trim().is_empty())
                    .unwrap_or_else(|| {
                        default_cli_command(
                            if cli_tool.is_empty() { "codex" } else { cli_tool.as_str() },
                            as_string(payload_obj.get("model"))
                                .or_else(|| as_string(current_obj.get("model")))
                                .unwrap_or_default()
                                .as_str(),
                        )
                    });
                if !command.contains("{prompt_file}") {
                    return Err(anyhow!("cli_command must include {{prompt_file}}"));
                }
                let (effective_cli_tool, normalized_cli_command) =
                    resolve_cli_fields(&cli_tool, &command);
                if let Some(model) = model_value.clone() {
                    current_obj.insert("model".to_string(), Value::String(model));
                }
                current_obj.insert("provider".to_string(), Value::String("cli".to_string()));
                current_obj.insert("cli_tool".to_string(), Value::String(effective_cli_tool.clone()));
                current_obj.insert(
                    "cli_command".to_string(),
                    Value::String(normalized_cli_command.clone()),
                );
                let runtime_obj = object_mut(current_obj.entry("runtime".to_string()).or_insert(json!({})));
                let env_obj = object_mut(runtime_obj.entry("env".to_string()).or_insert(json!({})));
                env_obj.insert(
                    "AGENT_CLI_COMMAND".to_string(),
                    Value::String(normalized_cli_command),
                );
                env_obj.insert("PROVIDER_TYPE".to_string(), Value::String("cli".to_string()));
                env_obj.insert("CI".to_string(), Value::String("1".to_string()));
                env_obj.insert(
                    "GIT_TERMINAL_PROMPT".to_string(),
                    Value::String("0".to_string()),
                );
                env_obj.insert(
                    "GH_PROMPT_DISABLED".to_string(),
                    Value::String("1".to_string()),
                );
                env_obj.insert("AGENT_CLI_TOOL".to_string(), Value::String(effective_cli_tool));
                if let Some(model) = model_value.clone() {
                    env_obj.insert("AGENT_MODEL".to_string(), Value::String(model.clone()));
                    env_obj.insert("PROVIDER_MODEL".to_string(), Value::String(model));
                }
            }
            "claude" | "openai" | "noop" => {
                current_obj.insert("provider".to_string(), Value::String(provider.clone()));
                current_obj.remove("cli_tool");
                current_obj.remove("cli_command");
                if let Some(model) = model_value.clone() {
                    current_obj.insert("model".to_string(), Value::String(model.clone()));
                }
                let runtime_obj = object_mut(current_obj.entry("runtime".to_string()).or_insert(json!({})));
                let env_obj = object_mut(runtime_obj.entry("env".to_string()).or_insert(json!({})));
                env_obj.remove("AGENT_CLI_COMMAND");
                env_obj.remove("AGENT_CLI_TOOL");
                env_obj.remove("AGENT_MODEL");
                env_obj.insert("PROVIDER_TYPE".to_string(), Value::String(provider.clone()));
                if let Some(model) = model_value {
                    env_obj.insert("PROVIDER_MODEL".to_string(), Value::String(model));
                } else {
                    env_obj.remove("PROVIDER_MODEL");
                }
            }
            _ => return Err(anyhow!("provider must be one of ['claude', 'cli', 'noop', 'openai']")),
        }

        let prompt_value = as_string(payload_obj.get("instruction"))
            .or_else(|| as_string(payload_obj.get("prompt")));

        self.store_agent(&aid, &Value::Object(current_obj.clone()))?;
        if let Some(prompt) = prompt_value {
            self.set_agent_prompt(&aid, &prompt)?;
        }
        Ok(Value::Object(current_obj.clone()))
    }

    pub fn list_tasks(&self, agent_id: &str, source: Option<&str>) -> Result<TasksResponse> {
        let aid = slug(agent_id);
        let agent = self
            .find_agent_value(&aid)?
            .ok_or_else(|| anyhow!("Agent not found"))?;
        let states = merged_tracker_states(&agent);
        let task_source_obj = agent
            .get("task_source")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        let runtime_env = agent
            .get("runtime")
            .and_then(Value::as_object)
            .and_then(|runtime| runtime.get("env"))
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        let task_source = source
            .map(|value| value.trim().to_lowercase())
            .filter(|value| !value.is_empty())
            .or_else(|| {
                task_source_obj
                    .get("type")
                    .and_then(Value::as_str)
                    .map(|value| value.trim().to_lowercase())
            })
            .unwrap_or_else(|| "local".to_string());

        let pick_value = |task_source_key: &str, env_key: &str| -> Option<String> {
            task_source_obj
                .get(task_source_key)
                .and_then(Value::as_str)
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty())
                .or_else(|| {
                    runtime_env
                        .get(env_key)
                        .and_then(Value::as_str)
                        .map(|value| value.trim().to_string())
                        .filter(|value| !value.is_empty())
                })
                .or_else(|| self.get_secrets(true).ok().and_then(|items| items.get(env_key).cloned()))
                .or_else(|| self.get_settings().ok().and_then(|items| items.get(env_key).cloned()))
                .or_else(|| std::env::var(env_key).ok())
        };

        if task_source == "linear" {
            let trigger_states = states
                .get("trigger")
                .map(|value| {
                    value
                        .split(',')
                        .map(|item| item.trim().to_string())
                        .filter(|item| !item.is_empty())
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();

            let api_key = pick_value("api_key", "LINEAR_API_KEY");
            let team = pick_value("team", "LINEAR_TEAM_NAME").or_else(|| Some("Fonyx".to_string()));
            let client = match create_task_client("linear", api_key.as_deref(), team.as_deref(), None, None, None) {
                Ok(client) => client,
                Err(error) => {
                    return Ok(TasksResponse {
                        source: "linear".to_string(),
                        items: Vec::new(),
                        error: Some(error.to_string()),
                    })
                }
            };

            if let crate::task_clients::TaskClient::Linear(linear) = client {
                let rt = tokio::runtime::Runtime::new().map_err(|e| anyhow!(e.to_string()))?;
                let tasks = rt.block_on(linear.fetch_ready_tasks(50, &trigger_states));
                return Ok(match tasks {
                    Ok(tasks) => TasksResponse {
                        source: "linear".to_string(),
                        items: tasks
                            .into_iter()
                            .map(|task| TaskItem {
                                id: task.identifier.clone().unwrap_or(task.id.clone()),
                                title: task.title,
                                description: Some(task.description),
                                status: None,
                                state: Some(task.state_name),
                                priority: Some(task.priority as i64),
                                url: Some(task.url),
                                assignee: None,
                                labels: task.labels,
                                path: None,
                            })
                            .collect(),
                        error: None,
                    },
                    Err(error) => TasksResponse {
                        source: "linear".to_string(),
                        items: Vec::new(),
                        error: Some(error.to_string()),
                    },
                });
            }
        }

        if task_source == "github" {
            let trigger_labels = states
                .get("trigger")
                .map(|value| {
                    value
                        .split(',')
                        .map(|item| item.trim().to_string())
                        .filter(|item| !item.is_empty())
                        .collect::<Vec<_>>()
                })
                .unwrap_or_else(|| vec!["po-ready".to_string()]);
            let repo = pick_value("repo", "AGENT_CTRL_GITHUB_REPO").or_else(|| pick_value("repo", "GITHUB_REPO"));
            let token = pick_value("token", "GITHUB_TOKEN");
            let client = match create_task_client("github", None, None, repo.as_deref(), token.as_deref(), None) {
                Ok(client) => client,
                Err(error) => {
                    return Ok(TasksResponse {
                        source: "github".to_string(),
                        items: Vec::new(),
                        error: Some(error.to_string()),
                    })
                }
            };

            if let crate::task_clients::TaskClient::GitHub(github) = client {
                let rt = tokio::runtime::Runtime::new().map_err(|e| anyhow!(e.to_string()))?;
                let tasks = rt.block_on(github.fetch_ready_tasks(50, &trigger_labels));
                return Ok(match tasks {
                    Ok(tasks) => TasksResponse {
                        source: "github".to_string(),
                        items: tasks
                            .into_iter()
                            .map(|task| TaskItem {
                                id: format!("#{}", task.number),
                                title: task.title,
                                description: Some(task.body),
                                status: None,
                                state: Some(task.state_name),
                                priority: None,
                                url: Some(task.url),
                                assignee: None,
                                labels: task.labels,
                                path: None,
                            })
                            .collect(),
                        error: None,
                    },
                    Err(error) => TasksResponse {
                        source: "github".to_string(),
                        items: Vec::new(),
                        error: Some(error.to_string()),
                    },
                });
            }

            return Ok(TasksResponse {
                source: "github".to_string(),
                items: Vec::new(),
                error: Some("GitHub client unavailable".to_string()),
            });
        }

        if task_source != "local" {
            return Ok(TasksResponse {
                source: task_source,
                items: Vec::new(),
                error: Some("Unsupported task source".to_string()),
            });
        }

        let tasks_dir = task_source_obj
            .get("path")
            .and_then(Value::as_str)
            .map(|value| value.to_string())
            .unwrap_or_else(|| format!("data/agents/{aid}/tasks"));
        let base = expand_path(&self.project_root, &tasks_dir);
        fs::create_dir_all(&base)?;
        let base_path = base.clone();
        let client = create_task_client("local", None, None, None, None, Some(&base_path))?;
        let items = if let crate::task_clients::TaskClient::Local(local) = client {
            local
                .fetch_ready_tasks(100)
                .unwrap_or_default()
                .into_iter()
                .map(|task| TaskItem {
                    id: task.identifier.clone().unwrap_or(task.id.clone()),
                    title: task.title,
                    description: Some(task.description),
                    status: None,
                    state: Some(task.state_name),
                    priority: Some(task.priority as i64),
                    url: Some(task.url),
                    assignee: None,
                    labels: task.labels,
                    path: Some(task.id),
                })
                .collect::<Vec<_>>()
        } else {
            Vec::new()
        };

        Ok(TasksResponse {
            source: "local".to_string(),
            items,
            error: None,
        })
    }

    pub fn list_directories(&self, req_path: Option<&str>) -> Result<FsDirsResponse> {
        let path = req_path
            .map(|value| expand_path(&self.project_root, value))
            .unwrap_or_else(|| self.project_root.clone());
        let path = path.canonicalize().unwrap_or(path);
        if !path.exists() || !path.is_dir() {
            return Err(anyhow!("Directory not found"));
        }

        let mut items = Vec::new();
        for entry in fs::read_dir(&path)? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') {
                continue;
            }
            let entry_path = entry.path();
            items.push(FsDirEntry {
                name,
                path: entry_path.to_string_lossy().to_string(),
                is_dir: entry_path.is_dir(),
            });
        }
        items.sort_by(|left, right| {
            right
                .is_dir
                .cmp(&left.is_dir)
                .then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
        });

        let root = path.to_string_lossy().to_string();
        let parent = path
            .parent()
            .map(|value| value.to_string_lossy().to_string())
            .filter(|value| value != &root);

        Ok(FsDirsResponse {
            path: root.clone(),
            root,
            parent,
            items,
        })
    }

    pub fn legacy_import(&self, include: Option<Vec<String>>) -> Result<LegacyImportResponse> {
        let folders = include
            .filter(|items| !items.is_empty())
            .unwrap_or_else(|| DEFAULT_LEGACY_FOLDERS.iter().map(|value| (*value).to_string()).collect());

        let mut imported = Vec::new();
        let mut skipped = Vec::new();

        for folder in folders {
            let folder_path = self.project_root.join(&folder);
            if !folder_path.exists() || !folder_path.is_dir() {
                skipped.push(LegacyImportSkipped {
                    folder,
                    reason: "missing".to_string(),
                });
                continue;
            }

            let env = parse_env_file(&folder_path.join(".env"));
            let payload = build_legacy_payload(&folder, &env);
            let agent = self.upsert_agent(&payload)?;
            let agent_id = agent
                .get("id")
                .and_then(Value::as_str)
                .unwrap_or(folder.as_str())
                .to_string();

            imported.push(LegacyImportItem { folder, agent_id });
        }

        Ok(LegacyImportResponse {
            ok: true,
            imported: imported.clone(),
            skipped,
            count: imported.len(),
        })
    }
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
    let cmd = if cmd.trim().is_empty() {
        default_cli_command("codex", &model)
    } else {
        cmd
    };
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
            "type": "rust",
            "working_dir": ".",
            "lock": format!("data/agents/{folder}/.run.lock"),
            "log": format!("data/agents/{folder}/{folder}.log"),
            "db": format!("data/agents/{folder}/state.db"),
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

#[tauri::command]
pub fn get_settings(app: AppHandle) -> Result<ItemsResponse, String> {
    let store = ControlPlaneStore::new(&app).map_err(|e| e.to_string())?;
    Ok(ItemsResponse {
        items: store.get_settings().map_err(|e| e.to_string())?,
    })
}

#[tauri::command]
pub fn set_settings(app: AppHandle, items: HashMap<String, String>) -> Result<UpdateResponse, String> {
    let store = ControlPlaneStore::new(&app).map_err(|e| e.to_string())?;
    let items = store.set_settings(&items).map_err(|e| e.to_string())?;
    Ok(UpdateResponse { ok: true, items })
}

#[tauri::command]
pub fn get_secrets(app: AppHandle, reveal: Option<bool>) -> Result<ItemsResponse, String> {
    let store = ControlPlaneStore::new(&app).map_err(|e| e.to_string())?;
    Ok(ItemsResponse {
        items: store
            .get_secrets(reveal.unwrap_or(false))
            .map_err(|e| e.to_string())?,
    })
}

#[tauri::command]
pub fn set_secrets(app: AppHandle, items: HashMap<String, String>) -> Result<OkResponse, String> {
    let store = ControlPlaneStore::new(&app).map_err(|e| e.to_string())?;
    store.set_secrets(&items).map_err(|e| e.to_string())?;
    Ok(OkResponse { ok: true })
}

#[tauri::command]
pub fn list_agents(app: AppHandle) -> Result<AgentsResponse, String> {
    let store = ControlPlaneStore::new(&app).map_err(|e| e.to_string())?;
    Ok(AgentsResponse {
        items: store.list_agents().map_err(|e| e.to_string())?,
    })
}

#[tauri::command]
pub fn get_agent_prompt(app: AppHandle, id: String) -> Result<AgentPromptResponse, String> {
    let store = ControlPlaneStore::new(&app).map_err(|e| e.to_string())?;
    Ok(AgentPromptResponse {
        id: slug(&id),
        prompt: store.get_agent_prompt(&id).map_err(|e| e.to_string())?,
    })
}

#[tauri::command]
pub fn set_agent_prompt(app: AppHandle, id: String, prompt: String) -> Result<OkResponse, String> {
    let store = ControlPlaneStore::new(&app).map_err(|e| e.to_string())?;
    store
        .set_agent_prompt(&id, &prompt)
        .map_err(|e| e.to_string())?;
    Ok(OkResponse { ok: true })
}

#[tauri::command]
pub fn upsert_agent(
    app: AppHandle,
    mut agent: Value,
    original_id: Option<String>,
) -> Result<AgentUpsertResponse, String> {
    let store = ControlPlaneStore::new(&app).map_err(|e| e.to_string())?;
    if let Some(original_id) = original_id {
        if let Some(obj) = agent.as_object_mut() {
            obj.insert("id".to_string(), Value::String(original_id));
        }
    }
    Ok(AgentUpsertResponse {
        ok: true,
        agent: store.upsert_agent(&agent).map_err(|e| e.to_string())?,
    })
}

#[tauri::command]
pub fn delete_agent(app: AppHandle, id: String) -> Result<AgentDeleteResponse, String> {
    let store = ControlPlaneStore::new(&app).map_err(|e| e.to_string())?;
    Ok(AgentDeleteResponse {
        ok: true,
        agent: store.delete_agent(&id).map_err(|e| e.to_string())?,
    })
}

#[tauri::command]
pub fn list_tasks(app: AppHandle, id: String, source: Option<String>) -> Result<TasksResponse, String> {
    let store = ControlPlaneStore::new(&app).map_err(|e| e.to_string())?;
    store
        .list_tasks(&id, source.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_directories(app: AppHandle, path: Option<String>) -> Result<FsDirsResponse, String> {
    let store = ControlPlaneStore::new(&app).map_err(|e| e.to_string())?;
    store
        .list_directories(path.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn import_legacy(app: AppHandle, include: Option<Vec<String>>) -> Result<LegacyImportResponse, String> {
    let store = ControlPlaneStore::new(&app).map_err(|e| e.to_string())?;
    store.legacy_import(include).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_cli_fields_prefers_explicit_cli_tool() {
        let (tool, cmd) = resolve_cli_fields("gemini", "codex exec -m gpt-5 {prompt_file}");
        assert_eq!(tool, "gemini");
        assert_eq!(cmd, "codex exec -m gpt-5 {prompt_file}");
    }

    #[test]
    fn resolve_cli_fields_detects_cli_tool_from_command_when_empty() {
        let (tool, cmd) = resolve_cli_fields("", "claude --print \"$(cat {prompt_file})\"");
        assert_eq!(tool, "claude");
        assert_eq!(cmd, "claude --print \"$(cat {prompt_file})\"");
    }

    #[test]
    fn legacy_payload_defaults_cli_command_when_missing() {
        let mut env = HashMap::new();
        env.insert("PROVIDER_TYPE".to_string(), "cli".to_string());
        let payload = build_legacy_payload("dev", &env);
        let command = payload
            .get("cli_command")
            .and_then(Value::as_str)
            .unwrap_or_default();
        assert!(command.contains("{prompt_file}"));
    }
}
