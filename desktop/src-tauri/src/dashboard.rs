use serde::Serialize;
use std::path::PathBuf;
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Manager};

use sysinfo::System;

#[derive(Debug, Serialize)]
pub struct MetricResponse {
    pub percent: f32,
    pub label: String,
    pub detail: String,
    pub available: bool,
}

#[derive(Debug, Serialize)]
pub struct GitStatusResponse {
    pub branch: String,
    pub changed_files: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct NativeService {
    pub name: String,
    pub pid: Option<i32>,
    pub status: String,
}

#[derive(Debug, Serialize)]
pub struct NativeServicesResponse {
    pub adapter: String,
    pub items: Vec<NativeService>,
}

#[derive(Debug, Serialize)]
pub struct SystemProcess {
    pub name: String,
    pub kind: String,
    pub command: String,
    pub pid: Option<i32>,
    pub cpu_pct: f32,
    pub mem_pct: f32,
    pub active: bool,
}

#[derive(Debug, Serialize)]
pub struct SystemInfoResponse {
    pub cpu_pct: f32,
    pub ram_pct: f32,
    pub opencode_active: bool,
    pub native_service_adapter: String,
    pub processes: Vec<SystemProcess>,
    pub native_services: Vec<NativeService>,
}

fn native_services_adapter() -> &'static str {
    if cfg!(target_os = "macos") {
        "launchd"
    } else if cfg!(target_os = "windows") {
        "windows-service"
    } else {
        "systemd-user"
    }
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

fn system_state() -> &'static Mutex<System> {
    static SYSTEM: OnceLock<Mutex<System>> = OnceLock::new();
    SYSTEM.get_or_init(|| Mutex::new(System::new_all()))
}

fn process_kind(command: &str, name: &str) -> Option<&'static str> {
    let command = command.to_lowercase();
    let name = name.to_lowercase();

    if command.contains("opencode") || name.contains("opencode") {
        Some("OpenCode")
    } else if command.contains("codex") || name.contains("codex") {
        Some("Codex")
    } else if command.contains("claude") || name.contains("claude") {
        Some("Claude")
    } else if command.contains("gemini") || name.contains("gemini") {
        Some("Gemini")
    } else {
        None
    }
}

fn process_pid(process: &sysinfo::Process) -> Option<i32> {
    process.pid().to_string().parse::<i32>().ok()
}

fn process_command(process: &sysinfo::Process) -> String {
    let command = process
        .cmd()
        .iter()
        .map(|part| part.to_string())
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ");

    if command.is_empty() {
        process.name().to_string()
    } else {
        command
    }
}

fn collect_native_services() -> NativeServicesResponse {
    let mut items = Vec::new();

    if cfg!(target_os = "macos") {
        if let Ok(output) = Command::new("/bin/launchctl").args(["list"]).output() {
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

                let name = parts[2].to_string();
                if !name.starts_with("com.agentctrl") {
                    continue;
                }

                let pid = parts[0].parse::<i32>().ok();
                let status = parts[1].to_string();
                items.push(NativeService { name, pid, status });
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
                if parts.len() < 4 {
                    continue;
                }

                let name = parts[0].to_string();
                if !name.starts_with("agent-ctrl") && !name.starts_with("com.agentctrl") {
                    continue;
                }

                let status = parts[3].to_string();
                items.push(NativeService {
                    name,
                    pid: None,
                    status,
                });
            }
        }
    }

    NativeServicesResponse {
        adapter: native_services_adapter().to_string(),
        items,
    }
}

#[tauri::command]
pub fn sys_cpu() -> Result<MetricResponse, String> {
    let mut system = system_state().lock().map_err(|e| e.to_string())?;
    system.refresh_cpu();
    let percent = system.global_cpu_info().cpu_usage().clamp(0.0, 100.0);
    Ok(MetricResponse {
        percent,
        label: "CPU".into(),
        detail: format!("{percent:.1}%"),
        available: true,
    })
}

#[tauri::command]
pub fn sys_mem() -> Result<MetricResponse, String> {
    let mut system = system_state().lock().map_err(|e| e.to_string())?;
    system.refresh_memory();
    let total = system.total_memory();
    let used = system.used_memory();
    let percent = if total == 0 {
        0.0
    } else {
        (used as f32 / total as f32) * 100.0
    }
    .clamp(0.0, 100.0);
    let total_mb = total / 1_000;
    let used_mb = used / 1_000;
    Ok(MetricResponse {
        percent,
        label: "RAM".into(),
        detail: format!("{used_mb} / {total_mb} MB"),
        available: total > 0,
    })
}

#[tauri::command]
pub fn sys_battery() -> Result<MetricResponse, String> {
    if !cfg!(target_os = "macos") {
        return Ok(MetricResponse {
            percent: 0.0,
            label: "Battery".into(),
            detail: "unavailable".into(),
            available: false,
        });
    }

    let output = Command::new("/usr/bin/pmset")
        .args(["-g", "batt"])
        .output()
        .map_err(|e| e.to_string())?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    let line = stdout
        .lines()
        .find(|value| value.contains('%'))
        .unwrap_or("")
        .trim();

    let percent = line
        .split('%')
        .next()
        .and_then(|left| left.split_whitespace().last())
        .and_then(|value| value.parse::<f32>().ok())
        .unwrap_or(0.0)
        .clamp(0.0, 100.0);
    let charging = line.to_lowercase().contains("charging");
    let state = if charging { "charging" } else { "discharging" };

    Ok(MetricResponse {
        percent,
        label: "Battery".into(),
        detail: format!("{percent:.0}% {state}"),
        available: true,
    })
}

#[tauri::command]
pub fn git_status(app: AppHandle) -> Result<GitStatusResponse, String> {
    let root = project_root(&app)?;
    let status = Command::new("git")
        .arg("-C")
        .arg(&root)
        .args(["status", "--porcelain=v1", "-b", "--untracked-files=normal"])
        .output()
        .map_err(|e| e.to_string())?;

    let stdout = String::from_utf8_lossy(&status.stdout);
    let mut branch = String::from("detached");
    let mut changed_files = Vec::new();

    for (idx, line) in stdout.lines().enumerate() {
        if idx == 0 && line.starts_with("## ") {
            branch = line
                .trim_start_matches("## ")
                .split("...")
                .next()
                .unwrap_or("detached")
                .trim()
                .to_string();
            continue;
        }

        if line.len() > 3 {
            changed_files.push(line[3..].trim().to_string());
        }
    }

    Ok(GitStatusResponse { branch, changed_files })
}

#[tauri::command]
pub fn native_services() -> Result<NativeServicesResponse, String> {
    Ok(collect_native_services())
}

#[tauri::command]
pub fn get_system_info() -> Result<SystemInfoResponse, String> {
    let mut system = system_state().lock().map_err(|e| e.to_string())?;
    system.refresh_all();

    let cpu_pct = system.global_cpu_info().cpu_usage().clamp(0.0, 100.0);
    let total_memory = system.total_memory();
    let used_memory = system.used_memory();
    let ram_pct = if total_memory == 0 {
        0.0
    } else {
        (used_memory as f32 / total_memory as f32) * 100.0
    }
    .clamp(0.0, 100.0);

    let native_services = collect_native_services();
    let native_service_adapter = native_services.adapter.clone();
    let total_memory = total_memory.max(1) as f32;

    let mut processes = Vec::new();
    let mut opencode_active = false;

    for process in system.processes().values() {
        let command = process_command(process);
        let name = process.name().to_string();
        let Some(kind) = process_kind(&command, &name) else {
            continue;
        };

        let pid = process_pid(process);
        let cpu_pct = process.cpu_usage().clamp(0.0, 100.0);
        let mem_pct = ((process.memory() as f32 / total_memory) * 100.0).clamp(0.0, 100.0);
        let active = cpu_pct >= 5.0;

        if kind == "OpenCode" || kind == "Codex" {
            opencode_active = true;
        }

        processes.push(SystemProcess {
            name: kind.to_string(),
            kind: kind.to_string(),
            command,
            pid,
            cpu_pct,
            mem_pct,
            active,
        });
    }

    processes.sort_by(|a, b| b.cpu_pct.total_cmp(&a.cpu_pct).then_with(|| b.mem_pct.total_cmp(&a.mem_pct)));
    processes.truncate(10);

    Ok(SystemInfoResponse {
        cpu_pct,
        ram_pct,
        opencode_active,
        native_service_adapter,
        processes,
        native_services: native_services.items,
    })
}
