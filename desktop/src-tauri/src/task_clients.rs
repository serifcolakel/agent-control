use anyhow::{anyhow, Context, Result};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;
#[cfg(test)]
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::sync::Mutex;

pub enum TaskClient {
    Linear(LinearClient),
    GitHub(GitHubClient),
    Local(LocalTrackerClient),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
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

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct LinearSyncPlan {
    pub state_name: Option<String>,
    pub add_label_names: Vec<String>,
    pub remove_label_names: Vec<String>,
    pub assignee_id: Option<String>,
}

impl LinearSyncPlan {
    fn to_input(
        &self,
        current_label_names: &[String],
        state_ids: &HashMap<String, String>,
        label_ids: &HashMap<String, String>,
    ) -> Result<Value> {
        let mut input = serde_json::Map::new();

        if let Some(state_name) = self
            .state_name
            .as_ref()
            .map(|value| value.trim())
            .filter(|value| !value.is_empty())
        {
            let state_id = state_ids
                .get(state_name)
                .cloned()
                .ok_or_else(|| anyhow!("Linear state not found: {state_name}"))?;
            input.insert("stateId".to_string(), Value::String(state_id));
        }

        if let Some(assignee_id) = self
            .assignee_id
            .as_ref()
            .map(|value| value.trim())
            .filter(|value| !value.is_empty())
        {
            input.insert("assigneeId".to_string(), Value::String(assignee_id.to_string()));
        }

        let mut label_set = Vec::new();
        let mut label_lookup = HashMap::new();
        for (name, id) in label_ids {
            label_lookup.insert(name.clone(), id.clone());
        }

        for current_label in current_label_names {
            if self.remove_label_names.contains(current_label) {
                continue;
            }
            if let Some(id) = label_lookup.get(current_label) {
                if !label_set.contains(id) {
                    label_set.push(id.clone());
                }
            }
        }

        for label_name in &self.add_label_names {
            if let Some(id) = label_lookup.get(label_name) {
                if !label_set.contains(id) {
                    label_set.push(id.clone());
                }
            }
        }

        if !label_set.is_empty() {
            input.insert(
                "labelIds".to_string(),
                Value::Array(label_set.into_iter().map(Value::String).collect()),
            );
        }

        Ok(Value::Object(input))
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct GitHubSyncPlan {
    pub trigger_labels: Vec<String>,
    pub in_progress_label: Option<String>,
    pub next_label: Option<String>,
    pub done_label: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GitHubIssueSummary {
    pub number: u64,
    pub title: String,
    pub body: String,
    pub labels: Vec<String>,
    pub url: String,
    pub state_name: String,
}

#[derive(Debug, Clone)]
pub struct LinearClient {
    client: Client,
    api_key: String,
    team_name: String,
    base_url: String,
    timeout: Duration,
    metadata: Arc<Mutex<Option<LinearMetadata>>>,
}

#[derive(Debug, Clone, Default)]
struct LinearMetadata {
    state_ids: HashMap<String, String>,
    label_ids: HashMap<String, String>,
}

impl LinearClient {
    pub fn new(api_key: impl Into<String>, team_name: impl Into<String>) -> Result<Self> {
        Self::with_base_url(
            api_key,
            team_name,
            "https://api.linear.app".to_string(),
            Duration::from_secs(30),
        )
    }

    pub fn with_base_url(
        api_key: impl Into<String>,
        team_name: impl Into<String>,
        base_url: impl Into<String>,
        timeout: Duration,
    ) -> Result<Self> {
        let client = Client::builder()
            .timeout(timeout)
            .build()
            .context("build Linear client")?;

        Ok(Self {
            client,
            api_key: api_key.into(),
            team_name: team_name.into(),
            base_url: base_url.into().trim_end_matches('/').to_string(),
            timeout,
            metadata: Arc::new(Mutex::new(None)),
        })
    }

    pub async fn fetch_ready_tasks(&self, limit: usize, trigger_states: &[String]) -> Result<Vec<TaskRecord>> {
        let (query, variables) = if trigger_states.is_empty() {
            (
                r#"
                query FetchIssues($teamName: String!, $first: Int!) {
                  issues(
                    first: $first,
                    filter: { team: { name: { eq: $teamName } } }
                  ) {
                    nodes {
                      id
                      identifier
                      title
                      description
                      priority
                      url
                      state { name }
                      labels { nodes { name } }
                    }
                  }
                }
                "#,
                json!({
                    "teamName": self.team_name,
                    "first": limit as i64,
                }),
            )
        } else {
            (
                r#"
                query FetchIssues($teamName: String!, $first: Int!, $states: [String!]) {
                  issues(
                    first: $first,
                    filter: {
                      team: { name: { eq: $teamName } }
                      state: { name: { in: $states } }
                    }
                  ) {
                    nodes {
                      id
                      identifier
                      title
                      description
                      priority
                      url
                      state { name }
                      labels { nodes { name } }
                    }
                  }
                }
                "#,
                json!({
                    "teamName": self.team_name,
                    "first": limit as i64,
                    "states": trigger_states,
                }),
            )
        };

        let response = self.graphql(query, variables).await?;
        let nodes = response
            .get("issues")
            .and_then(|issues| issues.get("nodes"))
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();

        let mut tasks = Vec::new();
        for node in nodes {
            let labels = node
                .get("labels")
                .and_then(|labels| labels.get("nodes"))
                .and_then(Value::as_array)
                .map(|items| {
                    items
                        .iter()
                        .filter_map(|item| item.get("name").and_then(Value::as_str))
                        .map(|value| value.to_string())
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();

            tasks.push(TaskRecord {
                id: node.get("id").and_then(Value::as_str).unwrap_or_default().to_string(),
                identifier: node.get("identifier").and_then(Value::as_str).map(|value| value.to_string()),
                title: node.get("title").and_then(Value::as_str).unwrap_or("Untitled").to_string(),
                description: node
                    .get("description")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string(),
                priority: node.get("priority").and_then(Value::as_u64).unwrap_or(4) as u32,
                state_name: node
                    .get("state")
                    .and_then(|state| state.get("name"))
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string(),
                url: node.get("url").and_then(Value::as_str).unwrap_or_default().to_string(),
                labels,
                metadata: HashMap::new(),
            });
        }

        Ok(tasks)
    }

    pub async fn publish_handoff(&self, issue_id: &str, body: &str) -> Result<()> {
        if body.trim().is_empty() {
            return Ok(());
        }

        let query = r#"
            mutation CreateComment($issueId: String!, $body: String!) {
              commentCreate(input: { issueId: $issueId, body: $body }) {
                success
              }
            }
        "#;
        self.graphql(
            query,
            json!({
                "issueId": issue_id,
                "body": body,
            }),
        )
        .await?;
        Ok(())
    }

    pub async fn sync_after_result(
        &self,
        issue_id: &str,
        current_label_names: &[String],
        plan: &LinearSyncPlan,
    ) -> Result<()> {
        let metadata = self.linear_metadata().await?;
        let input = plan.to_input(current_label_names, &metadata.state_ids, &metadata.label_ids)?;
        let query = r#"
            mutation UpdateIssue($issueId: String!, $input: IssueUpdateInput!) {
              issueUpdate(id: $issueId, input: $input) {
                success
              }
            }
        "#;
        self.graphql(
            query,
            json!({
                "issueId": issue_id,
                "input": input,
            }),
        )
        .await?;
        Ok(())
    }

    async fn linear_metadata(&self) -> Result<LinearMetadata> {
        let cached = self.metadata.lock().await.clone();
        if let Some(metadata) = cached {
            return Ok(metadata);
        }

        let query = r#"
            query TeamMetadata($teamName: String!) {
              teams(filter: { name: { eq: $teamName } }) {
                nodes {
                  states { nodes { id name } }
                  labels { nodes { id name } }
                }
              }
            }
        "#;
        let response = self
            .graphql(
                query,
                json!({
                    "teamName": self.team_name,
                }),
            )
            .await?;

        let teams = response
            .get("teams")
            .and_then(|teams| teams.get("nodes"))
            .and_then(Value::as_array)
            .ok_or_else(|| anyhow!("Linear team not found: {}", self.team_name))?;

        let first_team = teams.first().ok_or_else(|| anyhow!("Linear team not found: {}", self.team_name))?;
        let mut state_ids = HashMap::new();
        let mut label_ids = HashMap::new();

        for state in first_team
            .get("states")
            .and_then(|states| states.get("nodes"))
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            if let (Some(name), Some(id)) = (
                state.get("name").and_then(Value::as_str),
                state.get("id").and_then(Value::as_str),
            ) {
                state_ids.insert(name.to_string(), id.to_string());
            }
        }

        for label in first_team
            .get("labels")
            .and_then(|labels| labels.get("nodes"))
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            if let (Some(name), Some(id)) = (
                label.get("name").and_then(Value::as_str),
                label.get("id").and_then(Value::as_str),
            ) {
                label_ids.insert(name.to_string(), id.to_string());
            }
        }

        let metadata = LinearMetadata { state_ids, label_ids };
        *self.metadata.lock().await = Some(metadata.clone());
        Ok(metadata)
    }

    async fn graphql(&self, query: &str, variables: Value) -> Result<Value> {
        let payload = json!({
            "query": query,
            "variables": variables,
        });

        let response = self
            .client
            .post(format!("{}/graphql", self.base_url))
            .header("Authorization", self.api_key.clone())
            .header("Content-Type", "application/json")
            .json(&payload)
            .send()
            .await
            .with_context(|| format!("Linear request failed after {:?}: {}/graphql", self.timeout, self.base_url))?
            .error_for_status()
            .context("Linear API returned an error status")?;

        let blob: Value = response.json().await.context("parse Linear response")?;
        if let Some(errors) = blob.get("errors") {
            return Err(anyhow!("Linear GraphQL error: {errors}"));
        }

        Ok(blob.get("data").cloned().unwrap_or(Value::Null))
    }
}

#[derive(Debug, Clone)]
pub struct GitHubClient {
    client: Client,
    repo: String,
    token: String,
    base_url: String,
    timeout: Duration,
}

impl GitHubClient {
    pub fn new(repo: impl Into<String>, token: impl Into<String>) -> Result<Self> {
        Self::with_base_url(
            repo,
            token,
            "https://api.github.com".to_string(),
            Duration::from_secs(30),
        )
    }

    pub fn with_base_url(
        repo: impl Into<String>,
        token: impl Into<String>,
        base_url: impl Into<String>,
        timeout: Duration,
    ) -> Result<Self> {
        let client = Client::builder()
            .timeout(timeout)
            .build()
            .context("build GitHub client")?;

        Ok(Self {
            client,
            repo: repo.into(),
            token: token.into(),
            base_url: base_url.into().trim_end_matches('/').to_string(),
            timeout,
        })
    }

    pub async fn fetch_ready_tasks(&self, limit: usize, trigger_labels: &[String]) -> Result<Vec<GitHubIssueSummary>> {
        let url = format!(
            "{}/repos/{}/issues?state=open&per_page={}&sort=updated&direction=desc",
            self.base_url, self.repo, limit
        );
        let issues: Vec<Value> = self.request("GET", &url, None).await?;

        let mut tasks = Vec::new();
        for issue in issues {
            if issue.get("pull_request").is_some() {
                continue;
            }

            let labels = issue
                .get("labels")
                .and_then(Value::as_array)
                .map(|items| {
                    items
                        .iter()
                        .filter_map(|label| label.get("name").and_then(Value::as_str))
                        .map(|value| value.to_string())
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();

            let state_name = self.pick_state(&labels, trigger_labels);
            if state_name.is_none() {
                continue;
            }

            tasks.push(GitHubIssueSummary {
                number: issue.get("number").and_then(Value::as_u64).unwrap_or_default(),
                title: issue.get("title").and_then(Value::as_str).unwrap_or("Untitled issue").to_string(),
                body: issue.get("body").and_then(Value::as_str).unwrap_or_default().to_string(),
                labels,
                url: issue.get("html_url").and_then(Value::as_str).unwrap_or_default().to_string(),
                state_name: state_name.unwrap_or_else(|| "open".to_string()),
            });
        }

        Ok(tasks)
    }

    pub async fn publish_handoff(&self, issue_number: u64, body: &str) -> Result<()> {
        if body.trim().is_empty() {
            return Ok(());
        }

        let url = format!("{}/repos/{}/issues/{}/comments", self.base_url, self.repo, issue_number);
        let _: Value = self.request("POST", &url, Some(json!({ "body": body }))).await?;
        Ok(())
    }

    pub async fn sync_after_result(
        &self,
        issue_number: u64,
        current_labels: &[String],
        plan: &GitHubSyncPlan,
    ) -> Result<Vec<String>> {
        let mut labels = current_labels.to_vec();
        if let Some(in_progress_label) = plan.in_progress_label.as_ref() {
            labels.retain(|label| label != in_progress_label);
        }
        if let Some(next_label) = plan.next_label.as_ref() {
            if !next_label.trim().is_empty() && !labels.contains(next_label) {
                labels.push(next_label.clone());
            }
        }
        if let Some(done_label) = plan.done_label.as_ref() {
            if !done_label.trim().is_empty() && !labels.contains(done_label) {
                labels.push(done_label.clone());
            }
        }
        for trigger in &plan.trigger_labels {
            labels.retain(|label| label != trigger);
        }

        let url = format!("{}/repos/{}/issues/{}", self.base_url, self.repo, issue_number);
        let _: Value = self.request("PATCH", &url, Some(json!({ "labels": labels }))).await?;
        Ok(labels)
    }

    pub async fn move_to_in_progress(
        &self,
        issue_number: u64,
        current_labels: &[String],
        plan: &GitHubSyncPlan,
    ) -> Result<Vec<String>> {
        let mut labels = current_labels.to_vec();
        for trigger in &plan.trigger_labels {
            labels.retain(|label| label != trigger);
        }
        if let Some(in_progress_label) = plan.in_progress_label.as_ref() {
            if !labels.contains(in_progress_label) {
                labels.push(in_progress_label.clone());
            }
        }

        let url = format!("{}/repos/{}/issues/{}", self.base_url, self.repo, issue_number);
        let _: Value = self.request("PATCH", &url, Some(json!({ "labels": labels }))).await?;
        Ok(labels)
    }

    fn pick_state(&self, labels: &[String], trigger_labels: &[String]) -> Option<String> {
        if trigger_labels.is_empty() {
            return if labels.is_empty() {
                Some("open".to_string())
            } else {
                Some(labels[0].clone())
            };
        }

        for label in trigger_labels {
            if labels.contains(label) {
                return Some(label.clone());
            }
        }

        Some("open".to_string())
    }

    async fn request<T: serde::de::DeserializeOwned>(
        &self,
        method: &str,
        url: &str,
        body: Option<Value>,
    ) -> Result<T> {
        let http_method = method.parse::<reqwest::Method>().unwrap_or(reqwest::Method::GET);
        let mut builder = self.client.request(http_method, url);
        builder = builder
            .header("Accept", "application/vnd.github+json")
            .header("Authorization", format!("Bearer {}", self.token))
            .header("Content-Type", "application/json")
            .header("User-Agent", "agent-control-desktop")
            .header("X-GitHub-Api-Version", "2022-11-28");

        if let Some(body) = body {
            builder = builder.json(&body);
        }

        let response = builder
            .send()
            .await
            .with_context(|| format!("GitHub request failed after {:?}: {url}", self.timeout))?
            .error_for_status()
            .context("GitHub API returned an error status")?;

        response.json().await.context("parse GitHub response")
    }
}

#[derive(Debug, Clone)]
pub struct LocalTrackerClient {
    todo_dir: PathBuf,
    in_progress_dir: PathBuf,
    done_dir: PathBuf,
    blocked_dir: PathBuf,
}

impl LocalTrackerClient {
    pub fn new(tasks_dir: impl Into<PathBuf>) -> Result<Self> {
        let tasks_dir = tasks_dir.into();
        let todo_dir = tasks_dir.join("todo");
        let in_progress_dir = tasks_dir.join("in-progress");
        let done_dir = tasks_dir.join("done");
        let blocked_dir = tasks_dir.join("blocked");

        for directory in [&todo_dir, &in_progress_dir, &done_dir, &blocked_dir] {
            fs::create_dir_all(directory).with_context(|| format!("create task dir {}", directory.display()))?;
        }

        Ok(Self {
            todo_dir,
            in_progress_dir,
            done_dir,
            blocked_dir,
        })
    }

    pub fn fetch_ready_tasks(&self, limit: usize) -> Result<Vec<TaskRecord>> {
        let mut entries = Vec::new();
        for entry in fs::read_dir(&self.todo_dir).with_context(|| format!("read task dir {}", self.todo_dir.display()))? {
            let entry = entry?;
            let path = entry.path();
            if path.extension().and_then(|ext| ext.to_str()) != Some("md") {
                continue;
            }
            entries.push(path);
        }
        entries.sort();
        entries.truncate(limit);

        let mut tasks = Vec::new();
        for (index, path) in entries.into_iter().enumerate() {
            let identifier = path
                .file_stem()
                .and_then(|stem| stem.to_str())
                .unwrap_or("task")
                .to_string();
            let title = identifier.replace('-', " ");
            let description = fs::read_to_string(&path).unwrap_or_default();
            tasks.push(TaskRecord {
                id: path.to_string_lossy().to_string(),
                identifier: Some(identifier),
                title,
                description,
                priority: (index + 1) as u32,
                state_name: "Todo".to_string(),
                url: path.to_string_lossy().to_string(),
                labels: Vec::new(),
                metadata: HashMap::new(),
            });
        }

        Ok(tasks)
    }

    pub fn move_to_in_progress(&self, task: &TaskRecord) -> Result<TaskRecord> {
        let source = PathBuf::from(&task.id);
        if !source.exists() {
            return Err(anyhow!("task file not found: {}", source.display()));
        }

        let destination = self.in_progress_dir.join(
            source
                .file_name()
                .ok_or_else(|| anyhow!("invalid task file: {}", source.display()))?,
        );
        fs::rename(&source, &destination).with_context(|| {
            format!("move task to in-progress: {} -> {}", source.display(), destination.display())
        })?;

        Ok(Self::task_from_path(destination, "In Progress"))
    }

    pub fn publish_handoff(&self, task: &TaskRecord, body: &str) -> Result<()> {
        if body.trim().is_empty() {
            return Ok(());
        }

        let path = PathBuf::from(&task.id);
        if !path.exists() {
            return Err(anyhow!("task file not found: {}", path.display()));
        }

        let suffix = format!("\n\n---\n{}\n", body.trim());
        fs::OpenOptions::new()
            .append(true)
            .open(&path)
            .with_context(|| format!("open task file {}", path.display()))?
            .write_all(suffix.as_bytes())
            .with_context(|| format!("append handoff to {}", path.display()))?;

        Ok(())
    }

    pub fn move_after_result(&self, task: &TaskRecord, next_state: &str) -> Result<TaskRecord> {
        let source = PathBuf::from(&task.id);
        if !source.exists() {
            return Err(anyhow!("task file not found: {}", source.display()));
        }

        let destination_dir = match next_state.trim().to_lowercase().as_str() {
            "todo" => &self.todo_dir,
            "in-progress" => &self.in_progress_dir,
            "blocked" => &self.blocked_dir,
            _ => &self.done_dir,
        };

        let destination = destination_dir.join(
            source
                .file_name()
                .ok_or_else(|| anyhow!("invalid task file: {}", source.display()))?,
        );
        fs::rename(&source, &destination).with_context(|| {
            format!("move task after result: {} -> {}", source.display(), destination.display())
        })?;

        Ok(Self::task_from_path(destination, next_state))
    }

    fn task_from_path(path: PathBuf, state_name: &str) -> TaskRecord {
        let identifier = path
            .file_stem()
            .and_then(|stem| stem.to_str())
            .map(|value| value.to_string());
        let title = identifier
            .as_deref()
            .map(|value| value.replace('-', " "))
            .unwrap_or_else(|| "task".to_string());

        TaskRecord {
            id: path.to_string_lossy().to_string(),
            identifier,
            title,
            description: fs::read_to_string(&path).unwrap_or_default(),
            priority: 1,
            state_name: state_name.to_string(),
            url: path.to_string_lossy().to_string(),
            labels: Vec::new(),
            metadata: HashMap::new(),
        }
    }
}

#[cfg(test)]
pub fn unique_test_dir(prefix: &str) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or_default();
    std::env::temp_dir().join(format!("{prefix}-{nanos}"))
}

pub fn create_task_client(source_type: &str, api_key: Option<&str>, team: Option<&str>, repo: Option<&str>, token: Option<&str>, path: Option<&PathBuf>) -> Result<TaskClient> {
    match source_type {
        "local" => {
            let path = path.context("local task path required")?;
            Ok(TaskClient::Local(LocalTrackerClient::new(path)?))
        }
        "github" => {
            let repo = repo.context("GitHub repo required")?;
            let token = token.context("GitHub token required")?;
            Ok(TaskClient::GitHub(GitHubClient::new(repo, token)?))
        }
        _ => {
            let api_key = api_key.context("Linear API key required")?;
            let team = team.context("Linear team required")?;
            Ok(TaskClient::Linear(LinearClient::new(api_key, team)?))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::ErrorKind;
    use std::path::Path;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    async fn read_http_request(socket: &mut tokio::net::TcpStream) -> String {
        let mut buf = Vec::new();
        let mut chunk = [0u8; 4096];

        loop {
            let read = socket.read(&mut chunk).await.expect("read request");
            if read == 0 {
                break;
            }
            buf.extend_from_slice(&chunk[..read]);
            if buf.windows(4).any(|window| window == b"\r\n\r\n") {
                let header_end = buf
                    .windows(4)
                    .position(|window| window == b"\r\n\r\n")
                    .map(|pos| pos + 4)
                    .unwrap_or(buf.len());
                let headers = String::from_utf8_lossy(&buf[..header_end]);
                let content_length = headers
                    .lines()
                    .find_map(|line| line.strip_prefix("Content-Length: "))
                    .and_then(|value| value.trim().parse::<usize>().ok())
                    .unwrap_or(0);
                while buf.len().saturating_sub(header_end) < content_length {
                    let read = socket.read(&mut chunk).await.expect("read body");
                    if read == 0 {
                        break;
                    }
                    buf.extend_from_slice(&chunk[..read]);
                }
                break;
            }
        }

        String::from_utf8_lossy(&buf).to_string()
    }

    async fn spawn_http_server(
        responses: Vec<String>,
    ) -> Option<(String, Arc<Mutex<Vec<String>>>, tokio::task::JoinHandle<()>)> {
        let listener = match TcpListener::bind("127.0.0.1:0").await {
            Ok(listener) => listener,
            Err(error) if error.kind() == ErrorKind::PermissionDenied => {
                eprintln!("skipping networked task_client test: {error}");
                return None;
            }
            Err(error) => panic!("bind test server: {error}"),
        };
        let addr = listener.local_addr().expect("local addr");
        let request_log = Arc::new(Mutex::new(Vec::new()));
        let request_log_clone = Arc::clone(&request_log);

        let handle = tokio::spawn(async move {
            let mut responses = responses.into_iter();
            loop {
                let Ok((mut socket, _)) = listener.accept().await else {
                    break;
                };

                let request = read_http_request(&mut socket).await;
                request_log_clone.lock().await.push(request);

                let body = responses.next().unwrap_or_else(|| "{}".to_string());
                let response = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = socket.write_all(response.as_bytes()).await;
            }
        });

        Some((format!("http://{addr}"), request_log, handle))
    }

    #[tokio::test]
    async fn linear_client_builds_graphql_requests_and_syncs_labels() {
        let metadata_response = json!({
            "data": {
                "teams": {
                    "nodes": [{
                        "states": { "nodes": [
                            { "id": "state-todo", "name": "Todo" },
                            { "id": "state-done", "name": "Done" }
                        ]},
                        "labels": { "nodes": [
                            { "id": "label-done", "name": "done" },
                            { "id": "label-qa", "name": "qa" }
                        ]}
                    }]
                }
            }
        })
        .to_string();
        let update_response = json!({ "data": { "issueUpdate": { "success": true } } }).to_string();
        let Some((base_url, requests, handle)) =
            spawn_http_server(vec![metadata_response, update_response]).await
        else {
            return;
        };

        let client = LinearClient::with_base_url("lin_test", "Fonyx", base_url, Duration::from_secs(5)).unwrap();
        let plan = LinearSyncPlan {
            state_name: Some("Done".to_string()),
            add_label_names: vec!["done".to_string()],
            remove_label_names: vec!["qa".to_string()],
            assignee_id: Some("user-1".to_string()),
        };

        client
            .sync_after_result("issue-1", &["qa".to_string()], &plan)
            .await
            .unwrap();

        let requests = requests.lock().await.clone();
        assert_eq!(requests.len(), 2);
        assert!(requests[0].starts_with("POST /graphql HTTP/1.1"));
        assert!(requests[0].to_lowercase().contains("authorization: lin_test"));
        assert!(requests[0].contains("\"teamName\":\"Fonyx\""));
        assert!(requests[1].contains("\"issueId\":\"issue-1\""));
        assert!(requests[1].contains("\"stateId\":\"state-done\""));
        assert!(requests[1].contains("\"assigneeId\":\"user-1\""));
        assert!(requests[1].contains("\"labelIds\":[\"label-done\"]"));

        handle.abort();
    }

    #[tokio::test]
    async fn github_client_updates_labels_and_publishes_comments() {
        let issues_response = json!([
            {
                "number": 19,
                "title": "Track issue",
                "body": "Details",
                "labels": [
                    { "name": "po-ready" },
                    { "name": "feature" }
                ],
                "html_url": "https://github.com/org/repo/issues/19"
            }
        ])
        .to_string();
        let labels_response = json!({ "labels": ["feature", "in-progress"] }).to_string();
        let comment_response = json!({ "id": 1 }).to_string();
        let Some((base_url, requests, handle)) =
            spawn_http_server(vec![issues_response, labels_response, comment_response]).await
        else {
            return;
        };

        let client = GitHubClient::with_base_url("org/repo", "gh_test", base_url, Duration::from_secs(5)).unwrap();
        let tasks = client.fetch_ready_tasks(10, &["po-ready".to_string()]).await.unwrap();
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks[0].number, 19);

        let plan = GitHubSyncPlan {
            trigger_labels: vec!["po-ready".to_string()],
            in_progress_label: Some("in-progress".to_string()),
            next_label: Some("done".to_string()),
            done_label: Some("done".to_string()),
        };
        let updated = client
            .move_to_in_progress(19, &["po-ready".to_string(), "feature".to_string()], &plan)
            .await
            .unwrap();
        assert_eq!(updated, vec!["feature".to_string(), "in-progress".to_string()]);
        client.publish_handoff(19, "handoff summary").await.unwrap();

        let requests = requests.lock().await.clone();
        assert_eq!(requests.len(), 3);
        assert!(requests[0].starts_with("GET /repos/org/repo/issues?state=open&per_page=10&sort=updated&direction=desc HTTP/1.1"));
        assert!(requests[1].starts_with("PATCH /repos/org/repo/issues/19 HTTP/1.1"));
        assert!(requests[1].contains("\"labels\":[\"feature\",\"in-progress\"]"));
        assert!(requests[2].starts_with("POST /repos/org/repo/issues/19/comments HTTP/1.1"));
        assert!(requests[2].contains("\"body\":\"handoff summary\""));

        handle.abort();
    }

    #[test]
    fn local_tracker_moves_and_appends_handoff_text() {
        let root = unique_test_dir("agent-ctrl-task-client");
        let tracker = LocalTrackerClient::new(&root).unwrap();
        let task_path = tracker.todo_dir.join("alpha.md");
        fs::write(&task_path, "# Alpha\n").unwrap();

        let tasks = tracker.fetch_ready_tasks(10).unwrap();
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks[0].state_name, "Todo");

        let started = tracker.move_to_in_progress(&tasks[0]).unwrap();
        assert!(started.id.contains("in-progress"));
        assert_eq!(started.state_name, "In Progress");

        tracker.publish_handoff(&started, "handoff body").unwrap();
        let started_path = Path::new(&started.id);
        let content = fs::read_to_string(started_path).unwrap();
        assert!(content.contains("handoff body"));

        let moved = tracker.move_after_result(&started, "done").unwrap();
        assert!(moved.id.contains("done"));
        assert_eq!(moved.state_name, "done");

        match fs::remove_dir_all(&root) {
            Ok(()) => {}
            Err(err) if err.kind() == ErrorKind::NotFound => {}
            Err(err) => panic!("cleanup failed: {err}"),
        }
    }
}
