use crate::agent_runner::{git_current_branch, git_staged_files, now_utc, run_git_command, RunnerConfig, ProviderResult};
use crate::memory_store::MemoryStore;
use crate::task_clients::{GitHubClient, LinearClient, LocalTrackerClient, GitHubSyncPlan, LinearSyncPlan, TaskRecord};
use anyhow::{Context, Result};
use serde_json::Value;
use std::collections::HashMap;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::time::Instant;

pub struct TaskRunner {
    agent_id: String,
    tracker: Box<dyn TaskTracker>,
    provider: Box<dyn TaskProvider>,
    memory: Arc<MemoryStore>,
    max_tasks_per_cycle: usize,
    cooldown_minutes: u64,
    cfg: Arc<RunnerConfig>,
}

pub trait TaskTracker: Send + Sync {
    fn fetch_ready_tasks(&self, limit: usize) -> Result<Vec<TaskRecord>>;
    fn move_to_in_progress(&self, task: &TaskRecord) -> Result<TaskRecord>;
    fn publish_handoff(&self, task: &TaskRecord, result: &ProviderResult) -> Result<()>;
    fn move_after_result(&self, task: &TaskRecord, result: &ProviderResult) -> Result<TaskRecord>;
}

pub trait TaskProvider: Send + Sync {
    fn run(&self, task: &TaskRecord, context: &Value, prompt: &str, cfg: &RunnerConfig) -> Result<ProviderResult>;
}

pub struct LinearTracker {
    client: LinearClient,
    states: HashMap<String, String>,
    done_state: String,
    next_state: String,
    done_label: String,
}

impl LinearTracker {
    pub fn new(client: LinearClient, states: HashMap<String, String>) -> Self {
        let done_state = states.get("done").cloned().unwrap_or_else(|| "Done".to_string());
        let next_state = states.get("next_state").cloned().unwrap_or_else(|| "Done".to_string());
        let done_label = states.get("done_label").cloned().unwrap_or_else(|| "done".to_string());
        Self { client, states, done_state, next_state, done_label }
    }
}

impl TaskTracker for LinearTracker {
    fn fetch_ready_tasks(&self, limit: usize) -> Result<Vec<TaskRecord>> {
        let rt = tokio::runtime::Runtime::new()?;
        let trigger_states: Vec<String> = self.states.get("trigger")
            .cloned()
            .map(|s| s.split(',').map(|v| v.trim().to_string()).collect())
            .unwrap_or_default();
        Ok(rt.block_on(self.client.fetch_ready_tasks(limit, &trigger_states))?)
    }

    fn move_to_in_progress(&self, task: &TaskRecord) -> Result<TaskRecord> {
        Ok(task.clone())
    }

    fn publish_handoff(&self, task: &TaskRecord, result: &ProviderResult) -> Result<()> {
        let body = build_handoff_body(result);
        let rt = tokio::runtime::Runtime::new()?;
        Ok(rt.block_on(self.client.publish_handoff(&task.id, &body))?)
    }

    fn move_after_result(&self, task: &TaskRecord, result: &ProviderResult) -> Result<TaskRecord> {
        let rt = tokio::runtime::Runtime::new()?;
        let status = &result.status;
        let target_state = if status == "completed" {
            self.done_state.clone()
        } else {
            self.next_state.clone()
        };

        let plan = LinearSyncPlan {
            state_name: Some(target_state),
            add_label_names: if status == "completed" { vec![self.done_label.clone()] } else { Vec::new() },
            remove_label_names: Vec::new(),
            assignee_id: None,
        };

        let labels: Vec<String> = task.labels.clone();
        Ok(rt.block_on(self.client.sync_after_result(&task.id, &labels, &plan)).map(|_| task.clone())?)
    }
}

pub struct GitHubTracker {
    client: GitHubClient,
    trigger_labels: Vec<String>,
    in_progress_label: String,
    next_label: String,
    done_label: String,
}

impl GitHubTracker {
    pub fn new(client: GitHubClient, trigger_labels: Vec<String>, in_progress_label: String, next_label: String, done_label: String) -> Self {
        Self { client, trigger_labels, in_progress_label, next_label, done_label }
    }
}

impl TaskTracker for GitHubTracker {
    fn fetch_ready_tasks(&self, limit: usize) -> Result<Vec<TaskRecord>> {
        let rt = tokio::runtime::Runtime::new()?;
        let issues = rt.block_on(self.client.fetch_ready_tasks(limit, &self.trigger_labels))?;
        Ok(issues
            .into_iter()
            .map(|i| TaskRecord {
                id: i.number.to_string(),
                identifier: Some(format!("#{}", i.number)),
                title: i.title,
                description: i.body,
                priority: 1,
                state_name: i.state_name,
                url: i.url,
                labels: i.labels,
                metadata: HashMap::new(),
            })
            .collect())
    }

    fn move_to_in_progress(&self, task: &TaskRecord) -> Result<TaskRecord> {
        let rt = tokio::runtime::Runtime::new()?;
        let number = task.id.parse::<u64>().context("invalid issue number")?;
        let plan = GitHubSyncPlan {
            trigger_labels: self.trigger_labels.clone(),
            in_progress_label: Some(self.in_progress_label.clone()),
            next_label: Some(self.next_label.clone()),
            done_label: Some(self.done_label.clone()),
        };
        let updated = rt.block_on(self.client.move_to_in_progress(number, &task.labels, &plan))?;
        let mut task = task.clone();
        task.labels = updated;
        Ok(task)
    }

    fn publish_handoff(&self, task: &TaskRecord, result: &ProviderResult) -> Result<()> {
        let body = build_handoff_body(result);
        let rt = tokio::runtime::Runtime::new()?;
        let number = task.id.parse::<u64>().context("invalid issue number")?;
        Ok(rt.block_on(self.client.publish_handoff(number, &body))?)
    }

    fn move_after_result(&self, task: &TaskRecord, result: &ProviderResult) -> Result<TaskRecord> {
        let rt = tokio::runtime::Runtime::new()?;
        let number = task.id.parse::<u64>().context("invalid issue number")?;
        let plan = GitHubSyncPlan {
            trigger_labels: self.trigger_labels.clone(),
            in_progress_label: Some(self.in_progress_label.clone()),
            next_label: if result.status == "blocked" { Some(self.next_label.clone()) } else { None },
            done_label: if result.status == "completed" { Some(self.done_label.clone()) } else { None },
        };
        let updated = rt.block_on(self.client.sync_after_result(number, &task.labels, &plan))?;
        let mut task = task.clone();
        task.labels = updated;
        Ok(task)
    }
}

pub struct LocalTracker {
    client: LocalTrackerClient,
    states: HashMap<String, String>,
}

impl LocalTracker {
    pub fn new(client: LocalTrackerClient, states: HashMap<String, String>) -> Self {
        Self { client, states }
    }
}

impl TaskTracker for LocalTracker {
    fn fetch_ready_tasks(&self, limit: usize) -> Result<Vec<TaskRecord>> {
        Ok(self.client.fetch_ready_tasks(limit)?)
    }

    fn move_to_in_progress(&self, task: &TaskRecord) -> Result<TaskRecord> {
        Ok(self.client.move_to_in_progress(task)?)
    }

    fn publish_handoff(&self, task: &TaskRecord, result: &ProviderResult) -> Result<()> {
        let body = build_handoff_body(result);
        Ok(self.client.publish_handoff(task, &body)?)
    }

    fn move_after_result(&self, task: &TaskRecord, result: &ProviderResult) -> Result<TaskRecord> {
        let next_state = if result.status == "completed" {
            self.states.get("done").cloned().unwrap_or_else(|| "done".to_string())
        } else if result.status == "blocked" {
            self.states.get("blocked").cloned().unwrap_or_else(|| "blocked".to_string())
        } else {
            self.states.get("todo").cloned().unwrap_or_else(|| "todo".to_string())
        };
        Ok(self.client.move_after_result(task, &next_state)?)
    }
}

pub struct CliProvider {
    command: String,
    timeout_seconds: u64,
}

impl CliProvider {
    pub fn new(command: String, timeout_seconds: u64) -> Self {
        Self { command, timeout_seconds }
    }
}

impl TaskProvider for CliProvider {
    fn run(&self, task: &TaskRecord, context: &Value, prompt: &str, cfg: &RunnerConfig) -> Result<ProviderResult> {
        let started_at = Instant::now();
        let task_json = serde_json::json!({
            "id": task.id,
            "identifier": task.identifier,
            "title": task.title,
            "description": task.description,
            "url": task.url,
        });

        let context_path = std::env::temp_dir().join(format!("agent-ctrl-context-{}.json", std::process::id()));
        std::fs::write(&context_path, serde_json::to_string_pretty(context)?)?;
        let prompt_path = std::env::temp_dir().join(format!("agent-ctrl-prompt-{}.txt", std::process::id()));
        std::fs::write(&prompt_path, prompt)?;

        let mut cmd = self.command.replace("{prompt_file}", &prompt_path.to_string_lossy())
            .replace("{context_file}", &context_path.to_string_lossy())
            .replace("{task_file}", &task_json.to_string());

        if let Some(ref path) = cfg.task_source.path {
            cmd = cmd.replace("{TASKS_DIR}", &path.to_string_lossy());
        }

        cmd = cmd.replace("{TARGET_REPO_DIR}", &cfg.target_repo_dir.to_string_lossy());
        cmd = cmd.replace("{AGENT_ID}", &cfg.agent_id);

        std::env::set_var("CI", "1");
        std::env::set_var("GIT_TERMINAL_PROMPT", "0");
        std::env::set_var("GH_PROMPT_DISABLED", "1");
        std::env::set_var("TARGET_REPO_DIR", cfg.target_repo_dir.to_string_lossy().to_string());

        let parts: Vec<&str> = cmd.split_whitespace().collect();
        let (prog, args) = if let Some((first, rest)) = parts.split_first() {
            (*first, rest.to_vec())
        } else {
            return Ok(ProviderResult {
                status: "failed".to_string(),
                summary: "empty CLI command".to_string(),
                ..Default::default()
            });
        };

        let output = Command::new(prog)
            .args(&args)
            .current_dir(&cfg.target_repo_dir)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output();

        let _ = std::fs::remove_file(&context_path);
        let _ = std::fs::remove_file(&prompt_path);

        match output {
            Ok(out) => {
                let raw = format!(
                    "{}\n{}",
                    String::from_utf8_lossy(&out.stdout),
                    String::from_utf8_lossy(&out.stderr)
                );
                let status = if out.status.success() { "completed" } else { "failed" };
                let summary = extract_summary(&raw).unwrap_or_else(|| status.to_string());
                let duration = started_at.elapsed().as_secs().to_string();

                Ok(ProviderResult {
                    status: status.to_string(),
                    summary,
                    raw_output: raw.chars().take(2000).collect(),
                    run_meta: HashMap::from([
                        ("duration_seconds".to_string(), duration),
                        ("exit_code".to_string(), out.status.code().map(|c| c.to_string()).unwrap_or_default()),
                    ]),
                    payload: HashMap::new(),
                })
            }
            Err(e) => Ok(ProviderResult {
                status: "failed".to_string(),
                summary: e.to_string(),
                raw_output: e.to_string(),
                run_meta: HashMap::new(),
                payload: HashMap::new(),
            }),
        }
    }
}

fn build_handoff_body(result: &ProviderResult) -> String {
    let mut parts = Vec::new();
    if !result.summary.is_empty() {
        parts.push(result.summary.clone());
    }
    if !result.raw_output.is_empty() {
        let tail = result.raw_output.chars().take(500).collect::<String>();
        if tail.len() >= 500 {
            parts.push(format!("\n```\n{}\n...\n```", tail));
        } else if !result.summary.contains(&tail) {
            parts.push(format!("\n```\n{}\n```", tail));
        }
    }
    parts.join("\n\n")
}

fn extract_summary(raw: &str) -> Option<String> {
    let lines: Vec<&str> = raw.lines().take(10).collect();
    let text = lines.join(" ").trim().to_string();
    if text.len() > 200 {
        Some(format!("{}...", &text[..200]))
    } else {
        Some(text).filter(|s| !s.is_empty())
    }
}

pub struct NoopProvider;

impl TaskProvider for NoopProvider {
    fn run(&self, _task: &TaskRecord, _context: &Value, _prompt: &str, _cfg: &RunnerConfig) -> Result<ProviderResult> {
        Ok(ProviderResult {
            status: "completed".to_string(),
            summary: "noop provider".to_string(),
            raw_output: String::new(),
            run_meta: HashMap::new(),
            payload: HashMap::new(),
        })
    }
}

impl TaskRunner {
    pub fn new(
        agent_id: String,
        tracker: Box<dyn TaskTracker>,
        provider: Box<dyn TaskProvider>,
        memory: Arc<MemoryStore>,
        max_tasks_per_cycle: usize,
        cooldown_minutes: u64,
        cfg: Arc<RunnerConfig>,
    ) -> Self {
        Self {
            agent_id,
            tracker,
            provider,
            memory,
            max_tasks_per_cycle,
            cooldown_minutes,
            cfg,
        }
    }

    pub fn run_cycle(&self) -> Result<usize> {
        let _ = self.memory.record_event(&self.agent_id, "cycle_start", None, None, None);
        let candidates = self.tracker.fetch_ready_tasks(20)?;

        if candidates.is_empty() {
            log::info!("[{}] No eligible tasks found.", self.agent_id);
            let _ = self.memory.record_event(&self.agent_id, "idle", None, None, None);
            return Ok(0);
        }

        let mut processed = 0;
        for task in candidates {
            if processed >= self.max_tasks_per_cycle {
                break;
            }
            if self.memory.is_in_cooldown(&task.id)? {
                log::info!("[{}] Skipping {} (cooldown)", self.agent_id, task.identifier.clone().unwrap_or_default());
                continue;
            }

            self.process_task(&task)?;
            processed += 1;
        }

        Ok(processed)
    }

    fn process_task(&self, task: &TaskRecord) -> Result<()> {
        let started_at = now_utc();
        let identifier = task.identifier.clone().unwrap_or_default();
        let title = task.title.clone();
        log::info!("[{}] Processing {} ({})", self.agent_id, identifier, title);
        let _ = self.memory.record_event(&self.agent_id, "task_start", Some(&identifier), Some(&title), None);

        let task_cloned = match self.tracker.move_to_in_progress(task) {
            Ok(t) => t,
            Err(e) => {
                log::warn!("[{}] move_to_in_progress failed: {}", self.agent_id, e);
                task.clone()
            }
        };

        let context = self.memory.build_context(task);
        let prompt = self.build_prompt(task, &context);

        let result = match self.provider.run(task, &context, &prompt, &self.cfg) {
            Ok(r) => r,
            Err(e) => {
                let finished_at = now_utc();
                let failed_result = ProviderResult {
                    status: "failed".to_string(),
                    summary: format!("Task runner exception: {}", e),
                    raw_output: e.to_string(),
                    run_meta: HashMap::new(),
                    payload: HashMap::new(),
                };
                self.finalize_task(&task_cloned, &failed_result, &started_at, &finished_at, Some(&e.to_string()))?;
                let _ = self.memory.record_event(&self.agent_id, "task_failed", Some(&identifier), Some(&title), None);
                return Err(e);
            }
        };

        let finished_at = now_utc();
        self.finalize_task(&task_cloned, &result, &started_at, &finished_at, None)?;

        let event_type = if result.status == "completed" { "task_done" } else { "task_failed" };
        let _ = self.memory.record_event(&self.agent_id, event_type, Some(&identifier), Some(&title), None);
        log::info!("[{}] Task {} -> status={}", self.agent_id, identifier, result.status);
        Ok(())
    }

    fn finalize_task(&self, task: &TaskRecord, result: &ProviderResult, started_at: &str, finished_at: &str, error_text: Option<&str>) -> Result<()> {
        let provider_name = "CliProvider";
        self.memory.save_run(&self.agent_id, task, provider_name, result, started_at, finished_at, error_text)?;
        self.memory.save_handoff(task, result)?;

        if let Err(e) = self.tracker.publish_handoff(task, result) {
            log::warn!("[{}] Tracker handoff failed for {}: {}", self.agent_id, task.identifier.clone().unwrap_or_default(), e);
        }
        if let Err(e) = self.tracker.move_after_result(task, result) {
            log::warn!("[{}] Tracker state update failed for {}: {}", self.agent_id, task.identifier.clone().unwrap_or_default(), e);
        }

        if result.status != "completed" {
            self.memory.set_cooldown(&task.id, self.cooldown_minutes, &result.summary)?;
        } else {
            let _ = self.memory.clear_cooldown(&task.id);
        }

        Ok(())
    }

    fn build_prompt(&self, task: &TaskRecord, context: &Value) -> String {
        let instruction = self.cfg.instruction.clone().unwrap_or_default();
        let recent = serde_json::to_string_pretty(context).unwrap_or_default();
        let task_info = serde_json::to_string_pretty(&serde_json::json!({
            "id": task.id,
            "identifier": task.identifier,
            "title": task.title,
            "description": task.description,
            "url": task.url,
        }))
        .unwrap_or_default();

        format!(
            "{}\n\n## Task\n{}\n\n## Context\n{}\n\n## Instructions\nWork in {}.\nReport completion via handoff.",
            instruction.trim(),
            task_info,
            recent,
            self.cfg.target_repo_dir.to_string_lossy()
        )
    }

    pub fn commit_metadata(&self, task: &TaskRecord) -> Result<()> {
        let staged = git_staged_files(&self.cfg);
        if staged.is_empty() {
            return Ok(());
        }
        let branch = git_current_branch(&self.cfg).unwrap_or_else(|| "unknown".to_string());
        let msg = format!("chore(supervisor): update state for {} on {}", task.identifier.clone().unwrap_or_default(), branch);
        let _ = run_git_command(&self.cfg, &["commit", "-m", &msg], "metadata.commit");
        Ok(())
    }
}

pub fn create_tracker(
    source_type: &str,
    client: crate::task_clients::TaskClient,
    states: HashMap<String, String>,
) -> Result<Box<dyn TaskTracker>> {
    match source_type {
        "local" => {
            if let crate::task_clients::TaskClient::Local(c) = client {
                Ok(Box::new(LocalTracker::new(c, states)) as Box<dyn TaskTracker>)
            } else {
                anyhow::bail!("expected Local client")
            }
        }
        "github" => {
            if let crate::task_clients::TaskClient::GitHub(c) = client {
                let trigger_labels: Vec<String> = states
                    .get("trigger")
                    .cloned()
                    .map(|s| s.split(',').map(|v| v.trim().to_string()).collect())
                    .unwrap_or_default();
                Ok(Box::new(GitHubTracker::new(
                    c,
                    trigger_labels,
                    states.get("in_progress_label").cloned().unwrap_or_else(|| "in-progress".to_string()),
                    states.get("next_label").cloned().unwrap_or_else(|| "next".to_string()),
                    states.get("done_label").cloned().unwrap_or_else(|| "done".to_string()),
                )) as Box<dyn TaskTracker>)
            } else {
                anyhow::bail!("expected GitHub client")
            }
        }
        _ => {
            if let crate::task_clients::TaskClient::Linear(c) = client {
                Ok(Box::new(LinearTracker::new(c, states)) as Box<dyn TaskTracker>)
            } else {
                anyhow::bail!("expected Linear client")
            }
        }
    }
}

pub fn create_provider(provider_type: &str, cli_command: Option<&str>, _timeout_seconds: u64) -> Box<dyn TaskProvider> {
    match provider_type {
        "cli" => {
            let cmd = cli_command.unwrap_or("{prompt_file}").to_string();
            Box::new(CliProvider::new(cmd, 1200)) as Box<dyn TaskProvider>
        }
        _ => Box::new(NoopProvider) as Box<dyn TaskProvider>,
    }
}
