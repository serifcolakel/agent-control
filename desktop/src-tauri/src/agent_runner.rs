use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskRecord {
    pub id: String,
    pub identifier: Option<String>,
    pub title: String,
    pub description: String,
    pub priority: u32,
    pub state_name: String,
    pub url: String,
    pub labels: Vec<String>,
    pub metadata: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderResult {
    pub status: String,
    pub summary: String,
    pub raw_output: String,
    pub run_meta: HashMap<String, String>,
    pub payload: HashMap<String, String>,
}

impl Default for ProviderResult {
    fn default() -> Self {
        Self {
            status: "failed".to_string(),
            summary: String::new(),
            raw_output: String::new(),
            run_meta: HashMap::new(),
            payload: HashMap::new(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct RunnerConfig {
    pub agent_id: String,
    pub provider: String,
    pub model: Option<String>,
    pub timeout_seconds: u64,
    pub max_tasks_per_cycle: usize,
    pub cooldown_minutes_on_failure: u64,
    pub target_repo_dir: PathBuf,
    pub db_path: PathBuf,
    pub log_path: PathBuf,
    pub lock_path: PathBuf,
    pub working_dir: PathBuf,
    pub instruction: Option<String>,
    pub task_source: TaskSourceConfig,
    pub states: HashMap<String, String>,
    pub linear_api_key: Option<String>,
    pub linear_team_name: Option<String>,
    pub cli_command: Option<String>,
    pub agent_type: String,
    pub role: String,
    pub emoji: String,
    pub repo_sync: RepoSyncConfig,
}

#[derive(Debug, Clone)]
pub struct TaskSourceConfig {
    pub source_type: String,
    pub path: Option<PathBuf>,
    pub repo: Option<String>,
    pub token: Option<String>,
    pub team: Option<String>,
    pub api_key: Option<String>,
    pub trigger_states: Vec<String>,
}

impl Default for TaskSourceConfig {
    fn default() -> Self {
        Self {
            source_type: "linear".to_string(),
            path: None,
            repo: None,
            token: None,
            team: None,
            api_key: None,
            trigger_states: Vec::new(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct RepoSyncConfig {
    pub enabled: bool,
    pub remote: String,
    pub branch: String,
    pub checkout_branch: bool,
}

impl Default for RepoSyncConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            remote: "origin".to_string(),
            branch: String::new(),
            checkout_branch: false,
        }
    }
}

impl RunnerConfig {
    pub fn from_agent_config(agent: &Value, project_root: &Path) -> Result<Self> {
        let agent_id = agent
            .get("id")
            .and_then(Value::as_str)
            .map(|v| v.to_string())
            .unwrap_or_default();

        let role = agent
            .get("role")
            .and_then(Value::as_str)
            .map(|v| v.to_string())
            .unwrap_or_else(|| agent_id.clone());

        let agent_type = agent
            .get("agent_type")
            .and_then(Value::as_str)
            .map(|v| v.to_string())
            .unwrap_or_else(|| "cli".to_string());

        let emoji = agent
            .get("emoji")
            .and_then(Value::as_str)
            .map(|v| v.to_string())
            .unwrap_or_else(|| "🤖".to_string());

        let provider = agent
            .get("provider")
            .and_then(Value::as_str)
            .map(|v| v.to_string())
            .unwrap_or_else(|| "cli".to_string());

        let model = agent.get("model").and_then(Value::as_str).map(|v| v.to_string());

        let timeout_seconds = agent
            .get("timeout_seconds")
            .and_then(Value::as_u64)
            .unwrap_or(1200);

        let max_tasks_per_cycle = agent
            .get("max_tasks_per_cycle")
            .and_then(Value::as_u64)
            .unwrap_or(1) as usize;

        let cooldown_minutes_on_failure = agent
            .get("cooldown_minutes_on_failure")
            .and_then(Value::as_u64)
            .unwrap_or(20);

        let instruction = agent.get("instruction").and_then(Value::as_str).map(|v| v.to_string());

        let runtime = agent.get("runtime").and_then(Value::as_object).cloned().unwrap_or_default();
        let working_dir = resolve_path(
            runtime.get("working_dir").and_then(Value::as_str),
            project_root,
        )
        .unwrap_or_else(|| project_root.clone().to_path_buf());
        let db_path = resolve_path(runtime.get("db").and_then(Value::as_str), project_root)
            .unwrap_or_else(|| project_root.join("data/agents").join(&agent_id).join("state.db"));
        let log_path = resolve_path(runtime.get("log").and_then(Value::as_str), project_root)
            .unwrap_or_else(|| project_root.join("data/agents").join(&agent_id).join(format!("{agent_id}.log")));
        let lock_path = resolve_path(runtime.get("lock").and_then(Value::as_str), project_root)
            .unwrap_or_else(|| project_root.join("data/agents").join(&agent_id).join(".run.lock"));

        let task_source = parse_task_source(agent.get("task_source"), &runtime);
        let states = parse_states(agent.get("states"));

        let linear_api_key = resolve_string(agent.get("linear_api_key").and_then(Value::as_str), &runtime, "LINEAR_API_KEY");
        let linear_team_name = resolve_string(agent.get("linear_team_name").and_then(Value::as_str), &runtime, "LINEAR_TEAM_NAME");
        let cli_command = std::env::var("AGENT_CLI_COMMAND").ok();

        let repo_sync_obj = agent.get("repo_sync").and_then(Value::as_object).cloned().unwrap_or_default();
        let repo_sync = RepoSyncConfig {
            enabled: repo_sync_obj.get("enabled").and_then(Value::as_bool).unwrap_or(false),
            remote: repo_sync_obj.get("remote").and_then(Value::as_str).map(|v| v.to_string()).unwrap_or_else(|| "origin".to_string()),
            branch: repo_sync_obj.get("branch").and_then(Value::as_str).map(|v| v.to_string()).unwrap_or_default(),
            checkout_branch: repo_sync_obj.get("checkout_branch").and_then(Value::as_bool).unwrap_or(false),
        };

        let target_repo_dir = resolve_path(runtime.get("env").and_then(Value::as_object).and_then(|o| o.get("TARGET_REPO_DIR")).and_then(Value::as_str), project_root)
            .unwrap_or_else(|| working_dir.clone());

        Ok(Self {
            agent_id,
            provider,
            model,
            timeout_seconds,
            max_tasks_per_cycle,
            cooldown_minutes_on_failure,
            target_repo_dir,
            db_path,
            log_path,
            lock_path,
            working_dir,
            instruction,
            task_source,
            states,
            linear_api_key,
            linear_team_name,
            cli_command,
            agent_type,
            role,
            emoji,
            repo_sync,
        })
    }
}

fn resolve_path(raw: Option<&str>, fallback: &Path) -> Option<PathBuf> {
    match raw {
        Some(s) if !s.trim().is_empty() => {
            let p = Path::new(s);
            if p.is_absolute() {
                Some(p.to_path_buf())
            } else {
                Some(fallback.join(p))
            }
        }
        _ => None,
    }
}

fn resolve_string(agent_val: Option<&str>, runtime: &serde_json::Map<String, Value>, env_key: &str) -> Option<String> {
    agent_val
        .map(|v| v.to_string())
        .or_else(|| {
            runtime
                .get("env")
                .and_then(Value::as_object)
                .and_then(|o| o.get(env_key))
                .and_then(Value::as_str)
                .map(|v| v.to_string())
        })
        .or_else(|| std::env::var(env_key).ok())
}

fn parse_task_source(ts: Option<&Value>, runtime: &serde_json::Map<String, Value>) -> TaskSourceConfig {
    let obj = ts.and_then(Value::as_object).cloned().unwrap_or_default();
    let source_type = obj
        .get("type")
        .and_then(Value::as_str)
        .map(|v| v.to_string())
        .unwrap_or_else(|| {
            runtime
                .get("env")
                .and_then(Value::as_object)
                .and_then(|o| o.get("TRACKER_TYPE"))
                .and_then(Value::as_str)
                .map(|v| v.to_string())
                .unwrap_or_else(|| "linear".to_string())
        });

    let path: Option<PathBuf> = obj
        .get("path")
        .and_then(Value::as_str)
        .and_then(|v| resolve_path(Some(v), &PathBuf::from(".")))
        .or_else(|| {
            runtime
                .get("env")
                .and_then(Value::as_object)
                .and_then(|o| o.get("TASKS_DIR"))
                .and_then(Value::as_str)
                .map(|v| PathBuf::from(v))
        });

    let repo = obj
        .get("repo")
        .and_then(Value::as_str)
        .map(|v| v.to_string())
        .or_else(|| std::env::var("AGENT_CTRL_GITHUB_REPO").ok().or_else(|| std::env::var("GITHUB_REPO").ok()));

    let token = obj
        .get("token")
        .and_then(Value::as_str)
        .map(|v| v.to_string())
        .or_else(|| {
            runtime
                .get("env")
                .and_then(Value::as_object)
                .and_then(|o| o.get("GITHUB_TOKEN"))
                .and_then(Value::as_str)
                .map(|v| v.to_string())
        })
        .or_else(|| std::env::var("GITHUB_TOKEN").ok());

    let team = obj
        .get("team")
        .and_then(Value::as_str)
        .map(|v| v.to_string())
        .or_else(|| {
            runtime
                .get("env")
                .and_then(Value::as_object)
                .and_then(|o| o.get("LINEAR_TEAM_NAME"))
                .and_then(Value::as_str)
                .map(|v| v.to_string())
        });

    let api_key = obj
        .get("api_key")
        .and_then(Value::as_str)
        .map(|v| v.to_string())
        .or_else(|| {
            runtime
                .get("env")
                .and_then(Value::as_object)
                .and_then(|o| o.get("LINEAR_API_KEY"))
                .and_then(Value::as_str)
                .map(|v| v.to_string())
        });

    TaskSourceConfig {
        source_type,
        path,
        repo,
        token,
        team,
        api_key,
        trigger_states: Vec::new(),
    }
}

fn parse_states(states_val: Option<&Value>) -> HashMap<String, String> {
    let mut states = HashMap::new();
    if let Some(obj) = states_val.and_then(Value::as_object) {
        for (k, v) in obj {
            if let Some(s) = v.as_str() {
                states.insert(k.clone(), s.to_string());
            }
        }
    }
    states
}

pub fn project_root() -> Result<PathBuf> {
    let cwd = std::env::current_dir()?;
    let mut current = Some(cwd.as_path());
    while let Some(dir) = current {
        if dir.join("office.py").exists() || dir.join("desktop").join("package.json").exists() {
            return Ok(dir.to_path_buf());
        }
        current = dir.parent();
    }
    Err(anyhow!("could not resolve project root"))
}

pub fn run_git_command(cfg: &RunnerConfig, args: &[&str], context: &str) -> std::process::Output {
    let cmd = std::iter::once("git".to_string())
        .chain(args.iter().map(|s| s.to_string()))
        .collect::<Vec<_>>();
    let output = match Command::new(&cmd[0])
        .args(&cmd[1..])
        .current_dir(&cfg.target_repo_dir)
        .output()
    {
        Ok(output) => output,
        Err(e) => {
            log::warn!(
                "[{}] git {} failed (cmd error): {}",
                cfg.agent_id,
                context,
                e
            );
            return std::process::Output {
                status: std::process::ExitStatus::default(),
                stdout: Vec::new(),
                stderr: e.to_string().into_bytes(),
            };
        }
    };

    if output.status.code() != Some(0) {
        log::warn!(
            "[{}] git {} failed (rc={:?}): {}",
            cfg.agent_id,
            context,
            output.status.code(),
            String::from_utf8_lossy(&output.stderr).chars().take(200).collect::<String>()
        );
    }
    output
}

pub fn git_staged_files(cfg: &RunnerConfig) -> Vec<PathBuf> {
    let output = run_git_command(cfg, &["diff", "--cached", "--name-only"], "staged");
    if output.status.code() != Some(0) {
        return Vec::new();
    }
    output
        .stdout
        .split(|&b| b == b'\n')
        .filter(|line| !line.is_empty())
        .map(|line| PathBuf::from(String::from_utf8_lossy(line).trim().to_string()))
        .collect()
}

pub fn git_current_branch(cfg: &RunnerConfig) -> Option<String> {
    let output = run_git_command(cfg, &["rev-parse", "--abbrev-ref", "HEAD"], "branch");
    if output.status.code() != Some(0) {
        return None;
    }
    let branch = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if branch.is_empty() {
        None
    } else {
        Some(branch)
    }
}

pub fn now_utc() -> String {
    std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs().to_string())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_resolve_path_absolute() {
        let result = resolve_path(Some("/tmp/test"), Path::new("/home/user"));
        assert_eq!(result, PathBuf::from("/tmp/test"));
    }

    #[test]
    fn test_resolve_path_relative() {
        let result = resolve_path(Some("data/agents/test"), Path::new("/home/user"));
        assert_eq!(result, PathBuf::from("/home/user/data/agents/test"));
    }

    #[test]
    fn test_resolve_path_empty() {
        let result = resolve_path(None, Path::new("/home/user"));
        assert_eq!(result, PathBuf::from("/home/user"));
    }

    #[test]
    fn test_parse_states() {
        let json = serde_json::json!({
            "done": "Done",
            "todo": "Todo",
            "in_progress": "In Progress"
        });
        let states = parse_states(Some(&json));
        assert_eq!(states.get("done"), Some(&"Done".to_string()));
        assert_eq!(states.get("todo"), Some(&"Todo".to_string()));
        assert_eq!(states.get("in_progress"), Some(&"In Progress".to_string()));
    }
}
