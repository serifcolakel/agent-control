use crate::control_plane::ControlPlaneStore;
use crate::memory_store::MemoryStore;
use crate::task_clients::create_task_client;
use crate::task_runner::{create_provider, create_tracker, TaskRunner};
use crate::agent_runner::RunnerConfig;
use anyhow::{anyhow, Context, Result};
use rusqlite::Connection;
use serde::Serialize;
use serde_json::Value;
use std::convert::TryFrom;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use tauri::AppHandle;

#[derive(Debug, Serialize)]
pub struct ActionResponse {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub task_id: Option<String>,
}

#[derive(Debug, Clone)]
struct LifecycleConfig {
    id: String,
    label: String,
    executable_path: PathBuf,
    plist_path: PathBuf,
    db_path: PathBuf,
    lock_path: PathBuf,
    log_path: PathBuf,
    working_dir: PathBuf,
    launchd_mode: String,
    start_interval: u64,
    keep_alive: bool,
    env: HashMap<String, String>,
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

fn xml_escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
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

fn agent_config(app: &AppHandle, id: &str) -> Result<Value> {
    let store = ControlPlaneStore::new(app).context("open control plane store")?;
    let wanted = slug(id);
    store
        .list_agents()
        .context("list agents")?
        .into_iter()
        .find(|agent| {
            agent
                .get("id")
                .and_then(Value::as_str)
                .map(|value| value.eq_ignore_ascii_case(&wanted))
                .unwrap_or(false)
        })
        .ok_or_else(|| anyhow!("Agent not found"))
}

fn agent_runtime(app: &AppHandle, id: &str) -> Result<LifecycleConfig> {
    let root = crate::resolve_project_root().map_err(|e| anyhow!(e))?;
    let agent = agent_config(app, id)?;
    let agent_id = agent
        .get("id")
        .and_then(Value::as_str)
        .map(|value| value.to_string())
        .unwrap_or_else(|| slug(id));

    let runtime = agent.get("runtime").and_then(Value::as_object).cloned().unwrap_or_default();
    let launchd = agent.get("launchd").and_then(Value::as_object).cloned().unwrap_or_default();

    let working_dir_raw = runtime
        .get("working_dir")
        .and_then(Value::as_str)
        .unwrap_or(".");
    let working_dir = expand_path(&root, working_dir_raw);

    let plist_path_raw = runtime
        .get("plist")
        .and_then(Value::as_str)
        .map(|value| value.to_string())
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| format!("~/Library/LaunchAgents/com.agentctrl.{agent_id}.plist"));
    let plist_path = expand_path(&root, &plist_path_raw);

    let lock_path_raw = runtime
        .get("lock")
        .and_then(Value::as_str)
        .map(|value| value.to_string())
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| format!("data/agents/{agent_id}/.run.lock"));
    let lock_path = expand_path(&root, &lock_path_raw);
    let db_path_raw = runtime
        .get("db")
        .and_then(Value::as_str)
        .map(|value| value.to_string())
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| format!("data/agents/{agent_id}/state.db"));
    let db_path = expand_path(&root, &db_path_raw);

    let log_path_raw = runtime
        .get("log")
        .and_then(Value::as_str)
        .map(|value| value.to_string())
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| format!("data/agents/{agent_id}/{agent_id}.log"));
    let log_path = expand_path(&root, &log_path_raw);

    let executable_path = std::env::current_exe().context("resolve current executable path")?;

    let label_prefix = launchd
        .get("label_prefix")
        .and_then(Value::as_str)
        .unwrap_or("com.agentctrl")
        .trim()
        .trim_end_matches('.');
    let label = launchd
        .get("label")
        .and_then(Value::as_str)
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| format!("{label_prefix}.{agent_id}"));

    let launchd_mode = launchd
        .get("mode")
        .and_then(Value::as_str)
        .unwrap_or("daemon")
        .trim()
        .to_lowercase();
    let launchd_mode = if matches!(launchd_mode.as_str(), "job" | "interval") {
        "job".to_string()
    } else {
        "daemon".to_string()
    };

    let start_interval = if let Some(value) = launchd
        .get("start_interval")
        .and_then(Value::as_i64)
        .and_then(|value| u64::try_from(value).ok())
    {
        value
    } else {
        agent
            .get("start_interval_seconds")
            .and_then(Value::as_i64)
            .and_then(|value| u64::try_from(value).ok())
            .unwrap_or(0)
    };

    let keep_alive = launchd
        .get("keep_alive")
        .and_then(Value::as_bool)
        .unwrap_or(true);
    let mut env = HashMap::new();
    env.insert("PYTHONUNBUFFERED".to_string(), "1".to_string());
    env.insert("AGENT_ID".to_string(), agent_id.clone());
    env.insert("AGENT_CTRL_ROOT".to_string(), root.to_string_lossy().to_string());
    if let Some(runtime_env) = runtime.get("env").and_then(Value::as_object) {
        for (key, value) in runtime_env {
            env.insert(
                key.clone(),
                value
                    .as_str()
                    .map(|v| v.to_string())
                    .unwrap_or_else(|| value.to_string()),
            );
        }
    }

    Ok(LifecycleConfig {
        id: agent_id,
        label,
        executable_path,
        plist_path,
        db_path,
        lock_path,
        log_path,
        working_dir,
        launchd_mode,
        start_interval,
        keep_alive,
        env,
    })
}

fn render_env(env: &HashMap<String, String>) -> String {
    let mut rows = Vec::with_capacity(env.len() * 2);
    for (key, value) in env {
        rows.push(format!("        <key>{}</key>", xml_escape(key)));
        rows.push(format!("        <string>{}</string>", xml_escape(value)));
    }
    rows.join("\n")
}

fn render_plist(cfg: &LifecycleConfig) -> Result<String> {
    let log_out = cfg
        .log_path
        .to_string_lossy()
        .replace(".log", ".out.log");
    let log_err = cfg
        .log_path
        .to_string_lossy()
        .replace(".log", ".err.log");
    let keep_alive = if cfg.keep_alive {
        "<dict>\n        <key>SuccessfulExit</key>\n        <false/>\n    </dict>".to_string()
    } else {
        "<false/>".to_string()
    };
    let schedule_block = if cfg.launchd_mode == "job" {
        if cfg.start_interval > 0 {
            format!(
                "\n    <key>StartInterval</key>\n    <integer>{}</integer>\n",
                cfg.start_interval
            )
        } else {
            String::new()
        }
    } else {
        format!(
            "\n    <key>KeepAlive</key>\n    {}\n\n    <key>ThrottleInterval</key>\n    <integer>{}</integer>\n",
            keep_alive,
            if cfg.start_interval > 0 { cfg.start_interval } else { 60 }
        )
    };
    let once_arg = if cfg.launchd_mode == "job" {
        "\n        <string>--once</string>"
    } else {
        ""
    };

    if let Some(parent) = cfg.plist_path.parent() {
        fs::create_dir_all(parent)?;
    }
    if let Some(parent) = Path::new(&log_out).parent() {
        fs::create_dir_all(parent)?;
    }
    if let Some(parent) = Path::new(&log_err).parent() {
        fs::create_dir_all(parent)?;
    }

    Ok(format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>{label}</string>

    <key>ProgramArguments</key>
    <array>
        <string>{executable_path}</string>
        <string>--agent-service</string>
        <string>{agent_id}</string>
{once_arg}
    </array>

    <key>WorkingDirectory</key>
    <string>{working_dir}</string>

    <key>RunAtLoad</key>
    <true/>
{schedule_block}
    <key>ProcessType</key>
    <string>Background</string>

    <key>EnvironmentVariables</key>
    <dict>
{env_rows}
    </dict>

    <key>StandardOutPath</key>
    <string>{log_out}</string>

    <key>StandardErrorPath</key>
    <string>{log_err}</string>

    <key>ExitTimeOut</key>
    <integer>30</integer>
</dict>
</plist>
"#,
        label = xml_escape(&cfg.label),
        executable_path = xml_escape(&cfg.executable_path.to_string_lossy()),
        agent_id = xml_escape(&cfg.id),
        once_arg = once_arg,
        working_dir = xml_escape(&cfg.working_dir.to_string_lossy()),
        schedule_block = schedule_block,
        env_rows = render_env(&cfg.env),
        log_out = xml_escape(&log_out),
        log_err = xml_escape(&log_err),
    ))
}

fn write_plist(plist_path: &Path, content: &str) -> Result<PathBuf> {
    if let Some(parent) = plist_path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(plist_path, content)?;
    Ok(plist_path.to_path_buf())
}

fn run_launchctl(args: &[&str]) -> Result<()> {
    let status = Command::new("/bin/launchctl")
        .args(args)
        .status()
        .with_context(|| format!("launchctl {:?}", args))?;
    if !status.success() {
        log::warn!("launchctl {:?} exited with {:?}", args, status.code());
    }
    Ok(())
}

fn current_uid() -> Result<String> {
    let output = Command::new("/usr/bin/id").arg("-u").output()?;
    let uid = String::from_utf8(output.stdout)?.trim().to_string();
    if uid.is_empty() {
        Err(anyhow!("could not determine current uid"))
    } else {
        Ok(uid)
    }
}

fn bootout(label: &str) -> Result<()> {
    let uid = current_uid()?;
    run_launchctl(&["bootout", &format!("gui/{uid}/{label}")])
}

fn bootstrap(plist_path: &Path, label: &str) -> Result<()> {
    let uid = current_uid()?;
    let plist = plist_path.to_string_lossy().to_string();
    let target = format!("gui/{uid}/{label}");
    let domain = format!("gui/{uid}");
    let _ = run_launchctl(&["bootout", &target]);
    let _ = run_launchctl(&["bootstrap", &domain, &plist]);
    run_launchctl(&["enable", &target])
}

fn unlink_lock(lock_path: &Path) {
    if lock_path.exists() {
        let _ = fs::remove_file(lock_path);
    }
}

fn do_start(app: &AppHandle, id: &str) -> Result<()> {
    let cfg = agent_runtime(app, id)?;
    unlink_lock(&cfg.lock_path);
    let plist = render_plist(&cfg)?;
    let plist_path = write_plist(&cfg.plist_path, &plist)?;
    bootstrap(&plist_path, &cfg.label)?;
    Ok(())
}

fn do_stop(app: &AppHandle, id: &str) -> Result<()> {
    let cfg = agent_runtime(app, id)?;
    let _ = bootout(&cfg.label);
    unlink_lock(&cfg.lock_path);
    Ok(())
}

fn do_restart(app: &AppHandle, id: &str) -> Result<()> {
    let cfg = agent_runtime(app, id)?;
    let _ = bootout(&cfg.label);
    unlink_lock(&cfg.lock_path);
    let plist = render_plist(&cfg)?;
    let plist_path = write_plist(&cfg.plist_path, &plist)?;
    bootstrap(&plist_path, &cfg.label)?;
    Ok(())
}

fn do_install(app: &AppHandle, id: &str) -> Result<()> {
    let cfg = agent_runtime(app, id)?;
    let plist = render_plist(&cfg)?;
    let plist_path = write_plist(&cfg.plist_path, &plist)?;
    bootstrap(&plist_path, &cfg.label)?;
    Ok(())
}

fn do_uninstall(app: &AppHandle, id: &str) -> Result<()> {
    let cfg = agent_runtime(app, id)?;
    let _ = bootout(&cfg.label);
    let _ = fs::remove_file(&cfg.plist_path);
    unlink_lock(&cfg.lock_path);
    Ok(())
}

fn clear_agent_runtime_dir(_app: &AppHandle, id: &str) -> Result<()> {
    let root = crate::resolve_project_root().map_err(|e| anyhow!(e))?;
    let agent_id = slug(id);
    let runtime_root = root.join("data").join("agents");
    let runtime_dir = runtime_root.join(&agent_id);
    if runtime_dir.parent() != Some(runtime_root.as_path()) {
        return Err(anyhow!("refusing to clear unexpected runtime path"));
    }
    fs::create_dir_all(&runtime_dir)?;
    for entry in fs::read_dir(&runtime_dir)? {
        let entry = entry?;
        let path = entry.path();
        if path.is_dir() {
            fs::remove_dir_all(&path)?;
        } else {
            fs::remove_file(&path)?;
        }
    }
    Ok(())
}

fn do_clear_agent_runtime(app: &AppHandle, id: &str) -> Result<()> {
    if cfg!(target_os = "macos") {
        if let Ok(cfg) = agent_runtime(app, id) {
            let _ = bootout(&cfg.label);
            unlink_lock(&cfg.lock_path);
        }
    }
    clear_agent_runtime_dir(app, id)
}

fn do_run_once(app: &AppHandle, id: &str) -> Result<()> {
    let root = crate::resolve_project_root().map_err(|e| anyhow!(e))?;
    let agent = agent_config(app, id)?;
    let cfg = RunnerConfig::from_agent_config(&agent, &root).context("build runner config")?;
    let client = create_task_client(
        &cfg.task_source.source_type,
        cfg.task_source.api_key.as_deref(),
        cfg.task_source.team.as_deref(),
        cfg.task_source.repo.as_deref(),
        cfg.task_source.token.as_deref(),
        cfg.task_source.path.as_ref(),
    )
    .context("create task client")?;
    let tracker = create_tracker(&cfg.task_source.source_type, client, cfg.states.clone())
        .context("create task tracker")?;
    let provider = create_provider(&cfg.provider, cfg.cli_command.as_deref(), cfg.timeout_seconds);
    let memory = Arc::new(MemoryStore::new(&cfg.db_path).context("open memory store")?);

    let runner = TaskRunner::new(
        cfg.agent_id.clone(),
        tracker,
        provider,
        memory,
        cfg.max_tasks_per_cycle,
        cfg.cooldown_minutes_on_failure,
        Arc::new(cfg.clone()),
    );
    let processed = runner.run_cycle().context("run cycle")?;
    log::info!("run_once completed for {} processed={}", cfg.agent_id, processed);
    Ok(())
}

fn do_clear_cooldown(app: &AppHandle, id: &str, task_id: Option<&str>) -> Result<ActionResponse> {
    let cfg = agent_runtime(app, id)?;
    if let Some(parent) = cfg.db_path.parent() {
        fs::create_dir_all(parent)?;
    }

    let conn = Connection::open(&cfg.db_path).context("open runtime db for cooldown clear")?;
    let trimmed = task_id.map(str::trim).filter(|value| !value.is_empty());
    match trimmed {
        Some(task_identifier) => {
            conn.execute(
                "DELETE FROM cooldowns WHERE task_id = ?1",
                [task_identifier],
            )
            .context("delete cooldown by task_id")?;
        }
        None => {
            conn.execute("DELETE FROM cooldowns", [])
                .context("delete all cooldowns")?;
        }
    }

    Ok(ActionResponse {
        ok: true,
        error: None,
        task_id: trimmed.map(ToString::to_string),
    })
}

fn perform_action(app: &AppHandle, id: &str, action: &str, payload: Option<&Value>) -> Result<ActionResponse> {
    let normalized = action.trim().to_lowercase();
    if !matches!(
        normalized.as_str(),
        "run_once" | "clear_cooldown" | "clear_agent_runtime"
    ) && !cfg!(target_os = "macos")
    {
        return Err(anyhow!("launchd lifecycle is only supported on macOS"));
    }

    let response = match normalized.as_str() {
        "start" => do_start(app, id)?,
        "stop" => do_stop(app, id)?,
        "restart" => do_restart(app, id)?,
        "install" => do_install(app, id)?,
        "uninstall" => do_uninstall(app, id)?,
        "run_once" => do_run_once(app, id)?,
        "clear_cooldown" => {
            let task_id = payload
                .and_then(|value| value.get("task_id"))
                .and_then(Value::as_str);
            return do_clear_cooldown(app, id, task_id);
        }
        "clear_agent_runtime" => do_clear_agent_runtime(app, id)?,
        other => return Err(anyhow!("unsupported agent lifecycle action: {other}")),
    };

    let _ = response;
    Ok(ActionResponse {
        ok: true,
        error: None,
        task_id: None,
    })
}

#[tauri::command]
pub async fn agent_action(
    app: AppHandle,
    id: String,
    action: String,
    payload: Option<Value>,
) -> Result<ActionResponse, String> {
    let app_handle = app.clone();
    tokio::task::spawn_blocking(move || perform_action(&app_handle, &id, &action, payload.as_ref()))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}
