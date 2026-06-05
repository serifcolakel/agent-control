mod agent_stream;
mod agent_lifecycle;
mod control_plane;
mod task_clients;
mod agent_runner;
mod memory_store;
mod office_api;
mod dashboard;
mod task_runner;

use agent_stream::stream_agent_states;
use agent_runner::RunnerConfig;
use dashboard::{get_system_info, git_status, native_services, sys_battery, sys_cpu, sys_mem};
use agent_lifecycle::agent_action;
use control_plane::{
    delete_agent, get_agent_prompt, get_secrets, get_settings, import_legacy, list_agents,
    list_directories, list_tasks, set_agent_prompt, set_secrets, set_settings, upsert_agent,
};
use office_api::{improve_prompt, linear_issue, prompt_library, runtime_inspector, test_notification};
use rusqlite::Connection;
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::Mutex;
use std::thread;
use std::time::Duration;
use std::time::UNIX_EPOCH;
use task_clients::create_task_client;
use task_runner::{create_provider, create_tracker, TaskRunner};
use tauri::{async_runtime::JoinHandle, AppHandle, Manager};

const DEFAULT_SERVICE_INTERVAL_SECONDS: u64 = 10;

pub struct AppState {
    pub agent_stream: Mutex<Option<JoinHandle<()>>>,
}

fn is_project_root(dir: &Path) -> bool {
    dir.join("office.py").exists()
        || dir.join("desktop").join("package.json").exists()
        || dir.join("engine").join("data").join("agentctrl.db").exists()
}

pub(crate) fn resolve_project_root() -> Result<PathBuf, String> {
    if let Ok(raw_root) = std::env::var("AGENT_CTRL_ROOT") {
        let root = PathBuf::from(raw_root);
        if is_project_root(&root) {
            return Ok(root);
        }
    }

    if let Ok(cwd) = std::env::current_dir() {
        let mut current = Some(cwd.as_path());
        while let Some(dir) = current {
            if is_project_root(dir) {
                return Ok(dir.to_path_buf());
            }
            current = dir.parent();
        }
    }

    if let Ok(exe_path) = std::env::current_exe() {
        let mut current = exe_path.parent();
        while let Some(dir) = current {
            if is_project_root(dir) {
                return Ok(dir.to_path_buf());
            }
            current = dir.parent();
        }
    }

    Err("could not resolve project root".to_string())
}

fn load_agent_config(project_root: &Path, id: &str) -> Result<Value, String> {
    let db_path = project_root.join("engine").join("data").join("agentctrl.db");
    let conn = Connection::open(db_path).map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT config_json FROM agents WHERE lower(id)=lower(?1) LIMIT 1")
        .map_err(|e| e.to_string())?;
    let config_json: String = stmt
        .query_row([id], |row| row.get(0))
        .map_err(|e| e.to_string())?;
    serde_json::from_str(&config_json).map_err(|e| e.to_string())
}

fn run_agent_cycle_with_agent(project_root: &Path, agent: &Value) -> Result<usize, String> {
    let cfg = RunnerConfig::from_agent_config(&agent, project_root).map_err(|e| e.to_string())?;
    let client = create_task_client(
        &cfg.task_source.source_type,
        cfg.task_source.api_key.as_deref(),
        cfg.task_source.team.as_deref(),
        cfg.task_source.repo.as_deref(),
        cfg.task_source.token.as_deref(),
        cfg.task_source.path.as_ref(),
    )
    .map_err(|e| e.to_string())?;
    let tracker =
        create_tracker(&cfg.task_source.source_type, client, cfg.states.clone()).map_err(|e| e.to_string())?;
    let provider = create_provider(&cfg.provider, cfg.cli_command.as_deref(), cfg.timeout_seconds);
    let memory = Arc::new(
        memory_store::MemoryStore::new(&cfg.db_path).map_err(|e| format!("open memory store: {e}"))?,
    );
    let runner = TaskRunner::new(
        cfg.agent_id.clone(),
        tracker,
        provider,
        memory,
        cfg.max_tasks_per_cycle,
        cfg.cooldown_minutes_on_failure,
        Arc::new(cfg.clone()),
    );
    runner.run_cycle().map_err(|e| e.to_string())
}

fn resolve_service_interval(agent: &Value) -> (u64, &'static str) {
    let launchd_interval = agent
        .get("launchd")
        .and_then(Value::as_object)
        .and_then(|launchd| launchd.get("start_interval"))
        .and_then(Value::as_u64)
        .unwrap_or(0);
    let fallback_interval = agent
        .get("start_interval_seconds")
        .and_then(Value::as_u64)
        .unwrap_or(0);
    let (interval, source) = if launchd_interval > 0 {
        (launchd_interval, "launchd.start_interval")
    } else if fallback_interval > 0 {
        (fallback_interval, "start_interval_seconds")
    } else {
        (DEFAULT_SERVICE_INTERVAL_SECONDS, "default")
    };
    (interval.max(1), source)
}

fn parse_agent_service_args<I>(args: I) -> Result<Option<(String, bool)>, String>
where
    I: IntoIterator<Item = String>,
{
    let all_args: Vec<String> = args.into_iter().collect();
    let once = all_args.iter().any(|arg| arg == "--once");

    let mut candidate_ids: Vec<String> = Vec::new();

    for arg in &all_args {
        if let Some(value) = arg.strip_prefix("--agent-service=") {
            let trimmed = value.trim();
            if trimmed.is_empty() || trimmed.starts_with("--") {
                return Err("missing agent id for --agent-service".to_string());
            }
            candidate_ids.push(trimmed.to_string());
        }
    }

    for (index, arg) in all_args.iter().enumerate() {
        if arg != "--agent-service" {
            continue;
        }
        let Some(value) = all_args.get(index + 1) else {
            return Err("missing agent id for --agent-service".to_string());
        };
        let trimmed = value.trim();
        if trimmed.is_empty() || trimmed.starts_with("--") {
            return Err("missing agent id for --agent-service".to_string());
        }
        candidate_ids.push(trimmed.to_string());
    }

    if candidate_ids.is_empty() {
        return Ok(None);
    }

    let first = candidate_ids[0].clone();
    if candidate_ids.iter().any(|value| value != &first) {
        return Err("multiple --agent-service values provided".to_string());
    }

    Ok(Some((first, once)))
}

pub fn try_run_agent_service_from_args() -> Result<bool, String> {
    let Some((agent_id, once)) = parse_agent_service_args(std::env::args().skip(1))? else {
        return Ok(false);
    };
    let project_root = resolve_project_root()?;
    log::info!(
        "agent-service start agent_id={} once={} root={}",
        agent_id,
        once,
        project_root.display()
    );
    let mut last_interval_seconds: Option<u64> = None;
    loop {
        let loaded_agent = load_agent_config(&project_root, &agent_id);
        let (interval_seconds, interval_source) = loaded_agent
            .as_ref()
            .map(|agent| resolve_service_interval(agent))
            .unwrap_or((DEFAULT_SERVICE_INTERVAL_SECONDS, "default"));
        if last_interval_seconds != Some(interval_seconds) {
            log::info!(
                "agent-service {} interval_seconds={} source={}",
                agent_id,
                interval_seconds,
                interval_source
            );
            last_interval_seconds = Some(interval_seconds);
        }
        let cycle_result = loaded_agent.and_then(|agent| run_agent_cycle_with_agent(&project_root, &agent));
        match &cycle_result {
            Ok(processed) => log::info!("agent-service {} processed={}", agent_id, processed),
            Err(error) => log::error!("agent-service {} failed: {}", agent_id, error),
        }
        if once {
            if let Err(error) = cycle_result {
                return Err(format!("agent-service {agent_id} failed: {error}"));
            }
            break;
        }
        thread::sleep(Duration::from_secs(interval_seconds));
    }
    Ok(true)
}

fn office_version_path(app: &AppHandle) -> Result<PathBuf, String> {
    if let Ok(root) = resolve_project_root() {
        let office_py = root.join("office.py");
        if office_py.exists() {
            return Ok(office_py);
        }
    }

    let resource_dir = app.path().resource_dir().map_err(|e| e.to_string())?;
    let office_pyz = resource_dir.join(Path::new("python").join("office.pyz"));
    if office_pyz.exists() {
        return Ok(office_pyz);
    }

    Err("could not resolve office version path".to_string())
}

#[tauri::command]
fn get_version(app: AppHandle) -> Result<u64, String> {
    let path = office_version_path(&app)?;
    let version = std::fs::metadata(&path)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_secs())
        .unwrap_or(0);
    Ok(version)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_log::Builder::new().build())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(AppState {
            agent_stream: Mutex::new(None),
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                let app_handle = window.app_handle().clone();
                let taken_stream = {
                    let state = app_handle.state::<AppState>();
                    let mut guard = match state.agent_stream.lock() {
                        Ok(g) => g,
                        Err(_) => return,
                    };
                    guard.take()
                };
                if let Some(handle) = taken_stream {
                    handle.abort();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_version,
            get_settings,
            set_settings,
            get_secrets,
            set_secrets,
            list_agents,
            get_agent_prompt,
            set_agent_prompt,
            upsert_agent,
            delete_agent,
            stream_agent_states,
            get_system_info,
            sys_battery,
            sys_mem,
            sys_cpu,
            git_status,
            native_services,
            agent_action,
            list_tasks,
            list_directories,
            prompt_library,
            runtime_inspector,
            linear_issue,
            import_legacy,
            improve_prompt,
            test_notification,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Agent Control");
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_root_dir(prefix: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or_default();
        std::env::temp_dir().join(format!("{prefix}-{nanos}"))
    }

    #[test]
    fn service_interval_uses_launchd_start_interval_first() {
        let agent = json!({
            "launchd": { "start_interval": 25 },
            "start_interval_seconds": 5
        });
        assert_eq!(resolve_service_interval(&agent), (25, "launchd.start_interval"));
    }

    #[test]
    fn service_interval_falls_back_to_start_interval_seconds() {
        let agent = json!({
            "start_interval_seconds": 17
        });
        assert_eq!(resolve_service_interval(&agent), (17, "start_interval_seconds"));
    }

    #[test]
    fn service_interval_defaults_to_ten_seconds() {
        let agent = json!({});
        assert_eq!(resolve_service_interval(&agent), (10, "default"));
    }

    #[test]
    fn service_interval_is_clamped_to_minimum_one_second() {
        let agent = json!({
            "launchd": { "start_interval": 0 },
            "start_interval_seconds": 0
        });
        assert_eq!(resolve_service_interval(&agent), (10, "default"));

        let agent_with_bad_value = json!({
            "launchd": { "start_interval": 1 }
        });
        assert_eq!(resolve_service_interval(&agent_with_bad_value), (1, "launchd.start_interval"));
    }

    #[test]
    fn project_root_detects_office_py_marker() {
        let dir = temp_root_dir("agent-ctrl-root-office");
        fs::create_dir_all(&dir).expect("create temp dir");
        fs::write(dir.join("office.py"), "# marker").expect("write office marker");
        assert!(is_project_root(&dir));
        fs::remove_dir_all(&dir).expect("cleanup temp dir");
    }

    #[test]
    fn project_root_detects_desktop_package_marker() {
        let dir = temp_root_dir("agent-ctrl-root-desktop");
        fs::create_dir_all(dir.join("desktop")).expect("create desktop dir");
        fs::write(dir.join("desktop").join("package.json"), "{}").expect("write package marker");
        assert!(is_project_root(&dir));
        fs::remove_dir_all(&dir).expect("cleanup temp dir");
    }

    #[test]
    fn project_root_detects_engine_db_marker() {
        let dir = temp_root_dir("agent-ctrl-root-engine-db");
        fs::create_dir_all(dir.join("engine").join("data")).expect("create engine data dir");
        fs::write(dir.join("engine").join("data").join("agentctrl.db"), "").expect("write db marker");
        assert!(is_project_root(&dir));
        fs::remove_dir_all(&dir).expect("cleanup temp dir");
    }

    #[test]
    fn resolve_project_root_finds_marker_from_current_dir_ancestors() {
        let root = temp_root_dir("agent-ctrl-resolve-root");
        let nested = root.join("desktop").join("src-tauri");
        fs::create_dir_all(&nested).expect("create nested dir");
        fs::write(root.join("office.py"), "# marker").expect("write office marker");

        let previous = std::env::current_dir().expect("capture cwd");
        std::env::set_current_dir(&nested).expect("switch cwd");
        let resolved = resolve_project_root().expect("resolve project root");
        std::env::set_current_dir(&previous).expect("restore cwd");

        let resolved_canon = resolved.canonicalize().expect("canonicalize resolved");
        let root_canon = root.canonicalize().expect("canonicalize root");
        assert_eq!(resolved_canon, root_canon);
        fs::remove_dir_all(&root).expect("cleanup temp dir");
    }

    #[test]
    fn parse_agent_service_args_returns_none_for_non_service_invocation() {
        let parsed = parse_agent_service_args(vec!["--version".to_string()]).expect("parse args");
        assert!(parsed.is_none());
    }

    #[test]
    fn parse_agent_service_args_extracts_agent_and_once_flag() {
        let parsed = parse_agent_service_args(vec![
            "--agent-service".to_string(),
            "dev".to_string(),
            "--once".to_string(),
        ])
        .expect("parse args");
        assert_eq!(parsed, Some(("dev".to_string(), true)));
    }

    #[test]
    fn parse_agent_service_args_accepts_once_before_service_flag() {
        let parsed = parse_agent_service_args(vec![
            "--once".to_string(),
            "--agent-service".to_string(),
            "reviewer".to_string(),
        ])
        .expect("parse args");
        assert_eq!(parsed, Some(("reviewer".to_string(), true)));
    }

    #[test]
    fn parse_agent_service_args_requires_agent_id() {
        let error = parse_agent_service_args(vec!["--agent-service".to_string()]).expect_err("missing id should error");
        assert!(error.contains("missing agent id"));
    }

    #[test]
    fn parse_agent_service_args_rejects_flag_as_agent_id() {
        let error = parse_agent_service_args(vec![
            "--agent-service".to_string(),
            "--once".to_string(),
        ])
        .expect_err("flag cannot be agent id");
        assert!(error.contains("missing agent id"));
    }

    #[test]
    fn parse_agent_service_args_accepts_equals_syntax() {
        let parsed = parse_agent_service_args(vec![
            "--agent-service=qa-agent".to_string(),
            "--once".to_string(),
        ])
        .expect("parse args");
        assert_eq!(parsed, Some(("qa-agent".to_string(), true)));
    }

    #[test]
    fn parse_agent_service_args_rejects_conflicting_service_ids() {
        let error = parse_agent_service_args(vec![
            "--agent-service=qa-agent".to_string(),
            "--agent-service".to_string(),
            "dev-agent".to_string(),
        ])
        .expect_err("conflicting ids should error");
        assert!(error.contains("multiple --agent-service values"));
    }

    #[test]
    fn parse_agent_service_args_allows_duplicate_same_service_id() {
        let parsed = parse_agent_service_args(vec![
            "--agent-service=qa-agent".to_string(),
            "--agent-service".to_string(),
            "qa-agent".to_string(),
        ])
        .expect("same id duplicates should be accepted");
        assert_eq!(parsed, Some(("qa-agent".to_string(), false)));
    }

    #[test]
    fn parse_agent_service_args_rejects_empty_equals_value() {
        let error = parse_agent_service_args(vec!["--agent-service=".to_string()])
            .expect_err("empty equals value should error");
        assert!(error.contains("missing agent id"));
    }
}
