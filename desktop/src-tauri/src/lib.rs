mod agent_stream;
mod agent_lifecycle;
mod control_plane;
mod task_clients;
mod agent_runner;
mod memory_store;
mod office_api;
mod sidecar;
mod dashboard;
mod task_runner;

use agent_stream::stream_agent_states;
use dashboard::{get_system_info, git_status, native_services, sys_battery, sys_cpu, sys_mem};
use agent_lifecycle::agent_action;
use control_plane::{
    delete_agent, get_agent_prompt, get_secrets, get_settings, import_legacy, list_agents,
    list_directories, list_tasks, set_agent_prompt, set_secrets, set_settings, upsert_agent,
};
use office_api::{api_request, improve_prompt, prompt_library, runtime_inspector, test_notification};
use sidecar::SidecarHandle;
use std::sync::Mutex;
use std::time::UNIX_EPOCH;
use tauri::{async_runtime::JoinHandle, AppHandle, Manager};

pub struct AppState {
    pub sidecar: Mutex<Option<SidecarHandle>>,
    pub agent_stream: Mutex<Option<JoinHandle<()>>>,
}

#[tauri::command]
fn get_sidecar_port(state: tauri::State<'_, AppState>) -> Result<u16, String> {
    let guard = state.sidecar.lock().map_err(|e| e.to_string())?;
    match guard.as_ref() {
        Some(h) => Ok(h.port),
        None => Err("sidecar not started".into()),
    }
}

#[tauri::command]
fn get_version(app: AppHandle) -> Result<u64, String> {
    let path = sidecar::office_version_path(&app).map_err(|e| e.to_string())?;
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
            sidecar: Mutex::new(None),
            agent_stream: Mutex::new(None),
        })
        .setup(|app| {
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                match sidecar::spawn_python_sidecar(&handle).await {
                    Ok(h) => {
                        let state = handle.state::<AppState>();
                        let mut guard = state.sidecar.lock().expect("sidecar mutex poisoned");
                        *guard = Some(h);
                        log::info!("sidecar spawned");
                    }
                    Err(e) => log::error!("sidecar spawn failed: {e:?}"),
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                let app_handle = window.app_handle().clone();
                let taken = {
                    let state = app_handle.state::<AppState>();
                    let mut guard = match state.sidecar.lock() {
                        Ok(g) => g,
                        Err(_) => return,
                    };
                    guard.take()
                };
                if let Some(h) = taken {
                    h.shutdown();
                }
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
            get_sidecar_port,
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
            api_request,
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
            import_legacy,
            improve_prompt,
            test_notification,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Agent Control");
}
