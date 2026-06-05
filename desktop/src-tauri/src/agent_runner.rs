use anyhow::Result;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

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

#[allow(dead_code)]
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
    pub run_without_tasks: bool,
    pub task_source: TaskSourceConfig,
    pub states: HashMap<String, String>,
    pub linear_api_key: Option<String>,
    pub linear_team_name: Option<String>,
    pub cli_command: Option<String>,
    pub runtime_env: HashMap<String, String>,
    pub agent_type: String,
    pub role: String,
    pub emoji: String,
    pub repo_sync: RepoSyncConfig,
}

#[allow(dead_code)]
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

#[allow(dead_code)]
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

        let runtime = agent.get("runtime").and_then(Value::as_object).cloned().unwrap_or_default();
        let instruction = agent.get("instruction").and_then(Value::as_str).map(|v| v.to_string());
        let run_without_tasks = runtime
            .get("run_without_tasks")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        let working_dir = resolve_path(
            runtime.get("working_dir").and_then(Value::as_str),
            project_root,
        )
        .unwrap_or_else(|| project_root.to_path_buf());
        let db_path = resolve_path(runtime.get("db").and_then(Value::as_str), project_root)
            .unwrap_or_else(|| project_root.join("data/agents").join(&agent_id).join("state.db"));
        let log_path = resolve_path(runtime.get("log").and_then(Value::as_str), project_root)
            .unwrap_or_else(|| project_root.join("data/agents").join(&agent_id).join(format!("{agent_id}.log")));
        let lock_path = resolve_path(runtime.get("lock").and_then(Value::as_str), project_root)
            .unwrap_or_else(|| project_root.join("data/agents").join(&agent_id).join(".run.lock"));

        let task_source = parse_task_source(agent.get("task_source"), &runtime, project_root);
        let states = parse_states(
            agent.get("states"),
            agent
                .get("task_source")
                .and_then(Value::as_object)
                .and_then(|obj| obj.get("states")),
        );

        let linear_api_key = resolve_string(agent.get("linear_api_key").and_then(Value::as_str), &runtime, "LINEAR_API_KEY");
        let linear_team_name = resolve_string(agent.get("linear_team_name").and_then(Value::as_str), &runtime, "LINEAR_TEAM_NAME");
        let cli_command = agent
            .get("cli_command")
            .and_then(Value::as_str)
            .map(|v| v.to_string())
            .or_else(|| std::env::var("AGENT_CLI_COMMAND").ok());
        let provider = normalize_provider_for_rust_runtime(&provider, cli_command.as_deref());
        let runtime_env = runtime
            .get("env")
            .and_then(Value::as_object)
            .map(|obj| {
                obj.iter()
                    .filter_map(|(key, value)| value.as_str().map(|val| (key.clone(), val.to_string())))
                    .collect::<HashMap<String, String>>()
            })
            .unwrap_or_default();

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
            run_without_tasks,
            task_source,
            states,
            linear_api_key,
            linear_team_name,
            cli_command,
            runtime_env,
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

fn parse_task_source(
    ts: Option<&Value>,
    runtime: &serde_json::Map<String, Value>,
    project_root: &Path,
) -> TaskSourceConfig {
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
        .and_then(|v| resolve_path(Some(v), project_root))
        .or_else(|| {
            runtime
                .get("env")
                .and_then(Value::as_object)
                .and_then(|o| o.get("TASKS_DIR"))
                .and_then(Value::as_str)
                .and_then(|v| resolve_path(Some(v), project_root))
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

fn parse_states(states_val: Option<&Value>, task_source_states_val: Option<&Value>) -> HashMap<String, String> {
    let mut states = HashMap::new();
    if let Some(obj) = states_val.and_then(Value::as_object) {
        for (k, v) in obj {
            if let Some(s) = v.as_str() {
                states.insert(k.clone(), s.to_string());
            }
        }
    }

    if let Some(obj) = task_source_states_val.and_then(Value::as_object) {
        if !states.contains_key("trigger") {
            if let Some(trigger) = obj.get("trigger") {
                if let Some(trigger_list) = trigger.as_array() {
                    let joined = trigger_list
                        .iter()
                        .filter_map(Value::as_str)
                        .map(str::trim)
                        .filter(|item| !item.is_empty())
                        .collect::<Vec<_>>()
                        .join(",");
                    if !joined.is_empty() {
                        states.insert("trigger".to_string(), joined);
                    }
                } else if let Some(trigger_str) = trigger.as_str() {
                    let trimmed = trigger_str.trim();
                    if !trimmed.is_empty() {
                        states.insert("trigger".to_string(), trimmed.to_string());
                    }
                }
            }
        }

        if !states.contains_key("in_progress_label") {
            if let Some(value) = obj.get("in_progress").and_then(Value::as_str) {
                let trimmed = value.trim();
                if !trimmed.is_empty() {
                    states.insert("in_progress_label".to_string(), trimmed.to_string());
                }
            }
        }

        if !states.contains_key("next_label") {
            if let Some(value) = obj.get("next_state").and_then(Value::as_str) {
                let trimmed = value.trim();
                if !trimmed.is_empty() {
                    states.insert("next_label".to_string(), trimmed.to_string());
                }
            }
        }

        if !states.contains_key("done_label") {
            if let Some(value) = obj.get("done_label").and_then(Value::as_str) {
                let trimmed = value.trim();
                if !trimmed.is_empty() {
                    states.insert("done_label".to_string(), trimmed.to_string());
                }
            }
        }
    }

    states
}

pub fn now_utc() -> String {
    std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs().to_string())
        .unwrap_or_default()
}

fn normalize_provider_for_rust_runtime(provider: &str, cli_command: Option<&str>) -> String {
    let normalized = provider.trim().to_lowercase();
    if normalized == "cli" || normalized == "noop" {
        return normalized;
    }
    if cli_command.map(str::trim).is_some_and(|cmd| !cmd.is_empty()) {
        return "cli".to_string();
    }
    normalized
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_resolve_path_absolute() {
        let result = resolve_path(Some("/tmp/test"), Path::new("/home/user"));
        assert_eq!(result, Some(PathBuf::from("/tmp/test")));
    }

    #[test]
    fn test_resolve_path_relative() {
        let result = resolve_path(Some("data/agents/test"), Path::new("/home/user"));
        assert_eq!(result, Some(PathBuf::from("/home/user/data/agents/test")));
    }

    #[test]
    fn test_resolve_path_empty() {
        let result = resolve_path(None, Path::new("/home/user"));
        assert_eq!(result, None);
    }

    #[test]
    fn test_parse_states() {
        let json = serde_json::json!({
            "done": "Done",
            "todo": "Todo",
            "in_progress": "In Progress"
        });
        let states = parse_states(Some(&json), None);
        assert_eq!(states.get("done"), Some(&"Done".to_string()));
        assert_eq!(states.get("todo"), Some(&"Todo".to_string()));
        assert_eq!(states.get("in_progress"), Some(&"In Progress".to_string()));
    }

    #[test]
    fn test_parse_states_merges_task_source_states_for_github() {
        let task_source_states = serde_json::json!({
            "trigger": ["po-ready", "analysis"],
            "in_progress": "in-progress",
            "next_state": "next",
            "done_label": "done"
        });
        let states = parse_states(None, Some(&task_source_states));
        assert_eq!(states.get("trigger"), Some(&"po-ready,analysis".to_string()));
        assert_eq!(states.get("in_progress_label"), Some(&"in-progress".to_string()));
        assert_eq!(states.get("next_label"), Some(&"next".to_string()));
        assert_eq!(states.get("done_label"), Some(&"done".to_string()));
    }

    #[test]
    fn test_runner_config_parses_run_without_tasks() {
        let agent = serde_json::json!({
            "id": "dev",
            "provider": "cli",
            "runtime": {
                "working_dir": ".",
                "db": "data/agents/dev/state.db",
                "log": "data/agents/dev/dev.log",
                "lock": "data/agents/dev/.run.lock",
                "run_without_tasks": true
            }
        });
        let cfg = RunnerConfig::from_agent_config(&agent, Path::new("/tmp/agent-ctrl"))
            .expect("runner config");
        assert!(cfg.run_without_tasks);
    }

    #[test]
    fn test_provider_is_normalized_to_cli_when_cli_command_exists() {
        let agent = serde_json::json!({
            "id": "dev",
            "provider": "claude",
            "cli_command": "claude --print \"$(cat {prompt_file})\"",
            "runtime": {
                "working_dir": ".",
                "db": "data/agents/dev/state.db",
                "log": "data/agents/dev/dev.log",
                "lock": "data/agents/dev/.run.lock"
            }
        });
        let cfg = RunnerConfig::from_agent_config(&agent, Path::new("/tmp/agent-ctrl"))
            .expect("runner config");
        assert_eq!(cfg.provider, "cli");
    }

    #[test]
    fn test_runner_config_parses_runtime_env_map() {
        let agent = serde_json::json!({
            "id": "dev",
            "provider": "cli",
            "runtime": {
                "working_dir": ".",
                "db": "data/agents/dev/state.db",
                "log": "data/agents/dev/dev.log",
                "lock": "data/agents/dev/.run.lock",
                "env": {
                    "FOO": "bar",
                    "TARGET_REPO_DIR": "/tmp/repo"
                }
            }
        });
        let cfg = RunnerConfig::from_agent_config(&agent, Path::new("/tmp/agent-ctrl"))
            .expect("runner config");
        assert_eq!(cfg.runtime_env.get("FOO"), Some(&"bar".to_string()));
        assert_eq!(cfg.runtime_env.get("TARGET_REPO_DIR"), Some(&"/tmp/repo".to_string()));
    }

    #[test]
    fn test_parse_task_source_resolves_relative_path_from_project_root() {
        let ts = serde_json::json!({
            "type": "local",
            "path": "data/tasks"
        });
        let runtime = serde_json::Map::new();
        let parsed = parse_task_source(Some(&ts), &runtime, Path::new("/tmp/agent-ctrl"));
        assert_eq!(parsed.path, Some(PathBuf::from("/tmp/agent-ctrl/data/tasks")));
    }

    #[test]
    fn test_parse_task_source_resolves_runtime_tasks_dir_from_project_root() {
        let ts = serde_json::json!({
            "type": "local"
        });
        let mut runtime = serde_json::Map::new();
        runtime.insert(
            "env".to_string(),
            serde_json::json!({
                "TASKS_DIR": "queue/inbox"
            }),
        );
        let parsed = parse_task_source(Some(&ts), &runtime, Path::new("/tmp/agent-ctrl"));
        assert_eq!(parsed.path, Some(PathBuf::from("/tmp/agent-ctrl/queue/inbox")));
    }
}
