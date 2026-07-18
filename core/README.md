# Agent Control — Core

**Go backend for the Agent Control orchestration engine.** A single-binary, zero-dependency runtime that turns CLI-based AI coding tools into autonomous agents with task routing, shared memory, lifecycle hooks, and human-in-the-loop approval.

[![Go Version](https://img.shields.io/badge/go-1.25%2B-00ADD8.svg)](https://go.dev/)
[![Dependencies](https://img.shields.io/badge/dependencies-1-blue.svg)](go.mod)

---

## Architecture

```
agent-ctrl (runner)                         agent-api (server)
─────────────────────                       ──────────────────
                                              HTTP :8080
 Lock ──▶ Pre-Hooks                          │
  │                                          ├─ /api/agents (CRUD)
  ▼                                          ├─ /api/stream (SSE)
 Pre-flight Check                            ├─ /api/settings
  │                                          ├─ /api/secrets
  ▼                                          ├─ /api/hooks
 Task Discovery ◀── TrackerAdapter           ├─ /api/git/projects
  │        ├─ LocalTracker (MD files)        ├─ /api/analytics
  │        ├─ GitHubTracker (Issues API)     ├─ /api/pipelines
  │        └─ NoopTracker                    ├─ /api/approvals
  │                                          └─ /auth/github
  ▼
 Prompt Building ◀── PromptManager                agentctrl.db
  │                                          ┌──────────────────┐
  ▼                                          │ agents            │
 Provider Execution ◀── ProviderAdapter      │ hooks             │
  │        ├─ CliProvider (stdin pipe)       │ settings          │
  │        ├─ ClaudeProvider                 │ secrets           │
  │        └─ NoopProvider                   │ approvals         │
  │                                          │ pipelines         │
  ▼                                          │ pipeline_runs     │
 Result Tracking ◀── MemoryStore (SQLite)    │ runs              │
  │        ├─ SaveRun()                      └──────────────────┘
  │        ├─ SaveHandoff()
  │        ├─ PublishHandoff()               Per-agent state.db
  │        └─ MoveAfterResult()              ┌──────────────────┐
  │                                          │ runs              │
  ▼                                          │ handoffs          │
 Post-Hooks ──▶ Sleep (cron/interval/once)  │ events            │
                                              │ cooldowns         │
                                              │ kv_store          │
                                              └──────────────────┘
```

**Two binaries, one responsibility each:**

| Binary       | Package      | Purpose                                                                             | Runs             |
| ------------ | ------------ | ----------------------------------------------------------------------------------- | ---------------- |
| `agent-ctrl` | `cmd/runner` | Execute agent cycles: discover tasks, build prompts, run CLI tools, track results   | Per-agent daemon |
| `agent-api`  | `cmd/api`    | Serve REST API for the dashboard: agent CRUD, real-time SSE, settings, secrets, git | Once (shared)    |

**One database** (`core/data/agentctrl.db`) — shared by both binaries via WAL-mode SQLite. Each agent also gets a private `state.db` for runs, handoffs, events, and cooldowns.

---

## The Agent Cycle

Every agent follows the same lifecycle pattern. Here's what happens in a single cycle, traced through the code:

### 1. Lock Acquisition

```go
// cmd/runner/main.go:439
lock := lockfile.NewLockFile(cfg.LockPath())
if !lock.Acquire() { /* skip — another instance running */ }
```

Atomic file lock via `internal/lockfile`. Ensures only one instance of an agent runs at a time.

### 2. Environment Setup

```go
// cmd/runner/main.go:348-367
setupAgentEnv(cfg)
// → loads .env, control-plane settings, secrets, agent prompt
// → applies runtime config from agentctrl-config blocks
// → sets TARGET_REPO_DIR, LINEAR_API_KEY, etc.
```

Environment variables are loaded in priority order:

1. Shell environment (highest)
2. Control-plane secrets (from SQLite)
3. Control-plane settings (from SQLite)
4. `.env` file in working directory (lowest)

### 3. Pre-Hooks (Cycle Gate)

```go
// orchestrator/orchestrator.go:84
preResult := o.HookRunner.RunPreHooks(ctx)
if !preResult.Success { /* block cycle */ }
```

Runs all enabled `trigger=pre` hooks for this agent. If any hook has `abort_on_fail=true` and fails, the cycle is blocked (retries in 60s).

### 4. Pre-flight Check

```go
// cmd/runner/main.go:401
result := prov.PreflightCheck()
// → CLI provider: runs "Write 'OK'" through the CLI tool
// → Validates binary exists, API key works, timeout reasonable
```

For `cli` and `claude` providers, sends a trivial prompt through the CLI tool. On failure: records event, sends Telegram notification, sleeps 60 minutes.

### 5. Task Discovery

```go
// orchestrator/orchestrator.go:108
candidates, err := o.Tracker.FetchReadyTasks(20)
```

The `TrackerAdapter` interface fetches available tasks:

| Tracker           | Source                                                   | How                                    |
| ----------------- | -------------------------------------------------------- | -------------------------------------- |
| **LocalTracker**  | MD files in `todo/`, `in-progress/`, `done/`, `blocked/` | Reads YAML frontmatter + markdown body |
| **GitHubTracker** | GitHub Issues filtered by label                          | Uses GitHub REST API v3                |
| **NoopTracker**   | Nothing                                                  | Returns empty (prompt-only mode)       |

Tasks without labels go through the `states` map for bucket routing. Tasks with specific labels go to agents watching those labels.

### 6. Prompt Building

```go
// orchestrator/orchestrator.go:276
prompt := o.PromptManager.BuildPrompt(task, *ctx, o.AgentConfig)
```

The `PromptManager` (in `internal/strategies`) assembles the prompt from:

- **System prompt**: Agent's `instruction` field + response contract
- **Task context**: Title, description, priority
- **Memory context**: Recent events, handoffs, previous run summaries
- **Env context**: `{{variables}}` resolved from runtime env and shell env
- **Skills**: Agent's skill list appended as context

The `ResponseContract` specifies how the CLI tool should format its output (JSON schema, plain text, etc.).

### 7. Provider Execution

```go
// orchestrator/orchestrator.go:290
result = o.Provider.Run(task, *ctx, prompt)
```

The `ProviderAdapter` interface:

```go
// internal/provider/base.go:10
type ProviderAdapter interface {
    Run(task models.Task, memory models.MemoryContext, prompt string) models.ProviderResult
    PreflightCheck() models.ProviderResult
}
```

**CliProviderAdapter** (`internal/provider/cli.go`):

1. Write prompt to temp file
2. Substitute `{prompt_file}`, `{model_arg}`, `{model}` in command template
3. Pin CLI binary path (`which codex` → `/opt/homebrew/bin/codex`)
4. Set env vars: `SUPERVISOR_TASK_JSON`, `SUPERVISOR_MEMORY_JSON`
5. Execute with timeout + signal handling
6. Parse output: try JSON → extract summary → detect quota/auth errors
7. Extract run metadata: session_id, model, tokens (via regex)

**ClaudeProviderAdapter** (`internal/provider/claude.go`):

- Similar to CLI but tuned for `claude` CLI output format

### 8. Result Tracking

```go
// orchestrator/orchestrator.go:366-405
o.Memory.SaveRun(...)       // INSERT INTO runs
o.Memory.SaveHandoff(...)   // INSERT INTO handoffs
o.Tracker.PublishHandoff()  // Comment on GitHub Issue / write MD file
o.Tracker.MoveAfterResult() // Move label/bucket (done → next label; failed → blocked)
```

The result flows to three destinations:

1. **Agent state.db** → `runs` table (audit trail)
2. **Agent state.db** → `handoffs` table (context for next agent)
3. **Task source** → GitHub Issue comment or MD file update (label swap)

### 9. Cooldown & Pipeline

```go
// On failure: set cooldown (prevents immediate retry)
o.Memory.SetCooldown(task.ID, cooldownMinutes, result.Summary)
// On success: check if this is a pipeline step
o.checkAndAdvancePipeline(task, result)
```

Pipelines chain agents: a successful task triggers the next agent in the pipeline by writing a task file to the next agent's `todo/` directory.

### 10. Post-Hooks

```go
// orchestrator/orchestrator.go:332
o.HookRunner.RunPostHooks(postCtx)
```

Runs all enabled `trigger=post` hooks. Unlike pre-hooks, post-hook failures don't block the cycle — they're fire-and-forget.

### 11. Sleep / Schedule

```go
// cmd/runner/main.go:595-627
// Cron mode: calculate next cron trigger
next := cron.NextRun(cfg.CronExpression(), time.Now())
// Interval mode: sleep StartIntervalSeconds
sleepDuration := cfg.StartIntervalSeconds  // default: 60
```

Three scheduling modes:
| Mode | Config | Behavior |
|---|---|---|
| **daemon** | `launchd.mode=daemon` or default | Sleep `start_interval_seconds`, repeat |
| **cron** | `launchd.mode=cron` + `launchd.cron_expression="*/5 * * * *"` | Sleep until next cron trigger |
| **once** | `--once` flag | Run one cycle, exit |

---

## Provider System

### Interface

```go
type ProviderAdapter interface {
    Run(task Task, memory MemoryContext, prompt string) ProviderResult
    PreflightCheck() ProviderResult
}
```

### CLI Provider (the universal bridge)

The CLI provider is the core abstraction. It turns any CLI tool into a provider by piping a prompt through stdin:

```bash
cat "{prompt_file}" | codex exec {model_arg} \
  --sandbox danger-full-access \
  --dangerously-bypass-approvals-and-sandbox -
```

Template variables:
| Variable | Source | Example |
|---|---|---|
| `{prompt_file}` | Temp file path | `/tmp/prompt-abc123.md` |
| `{model_arg}` | `-m sonnet` or `""` | `-m sonnet` |
| `{model}` | `AGENT_MODEL` env or config | `sonnet` |

### Output Parsing

The provider tries three strategies to extract a structured result:

1. **JSON parse** — If stdout is valid JSON with `summary`/`message` field
2. **JSON extraction** — Find `{...}` block in stdout and parse it
3. **Raw text** — Use first 700 chars of stdout as summary

Run metadata is extracted via regex:

```go
session_id:       "session id: (.*)"
model:            "model: (.*)"
prompt_tokens:    "input tokens: (\d+)"
completion_tokens: "output tokens: (\d+)"
total_tokens:     "total tokens: (\d+)"
```

### Quota Detection

The provider detects quota/auth failures and marks them as `blocked` (not `failed`) so the orchestrator knows to pause, not retry with a cooldown penalty:

```go
// internal/provider/base.go:25
var quotaPatterns = []struct{ re *regexp.Regexp; desc string }{
    {re: `(?i)(rate\s*limit|quota\s*exceeded|...)`, desc: "Rate limit or quota exceeded"},
    {re: `(?i)(insufficient\s*(funds|balance|credit)|...)`, desc: "Insufficient credit/funds"},
    {re: `(?i)(unauthorized|invalid\s*api\s*key|...)`, desc: "Invalid or unauthorized API key"},
    {re: `\b(429|401)\b`, desc: "HTTP error 429/401 detected"},
}
```

### Adding a New Provider

```go
// 1. Implement the interface
type MyProviderAdapter struct { /* ... */ }

func (p *MyProviderAdapter) Run(task models.Task, mem models.MemoryContext, prompt string) models.ProviderResult {
    // Your execution logic
}

func (p *MyProviderAdapter) PreflightCheck() models.ProviderResult {
    return provider.DefaultPreflightCheck()
}

// 2. Register in cmd/runner/main.go
func buildProvider(cfg *config.AgentConfig) provider.ProviderAdapter {
    switch cfg.Provider {
    case "my-provider":
        return NewMyProviderAdapter(...)
    // ...
    }
}
```

### Adding a New CLI Tool

Edit `core/data/cli_tools.json`:

```json
{
  "id": "my-tool",
  "name": "MyTool",
  "default_command": "cat \"{prompt_file}\" | mytool {model_arg}",
  "models_command": "mytool models"
}
```

That's it — no code changes needed. The CLI provider auto-discovers the command template.

---

## Task Discovery

### TrackerAdapter Interface

```go
// internal/tracker/base.go:7
type TrackerAdapter interface {
    FetchReadyTasks(limit int) ([]models.Task, error)
    MoveToInProgress(task models.Task) error
    PublishHandoff(task models.Task, result models.ProviderResult) error
    MoveAfterResult(task models.Task, result models.ProviderResult) error
}
```

### Local Tracker (`internal/tracker/local.go`)

Manages tasks as MD files in directory buckets:

```
data/agents/backend-dev/tasks/
├── todo/           # Ready for pickup
│   └── 001-add-healthcheck.md
├── in-progress/    # Agent is working on it
├── done/           # Completed successfully
└── blocked/        # Failed or blocked
```

Task file format (YAML frontmatter + markdown body):

```markdown
---
id: add-healthcheck
title: Add health check endpoint
---

Add a GET /health endpoint to the API that returns {"status": "ok"}.
```

### GitHub Tracker (`internal/tracker/github.go`)

Uses the GitHub Issues API to discover tasks by label:

```go
tracker.NewGitHubTrackerAdapter(
    repo="owner/repo",
    token=os.Getenv("GITHUB_TOKEN"),
    states=map[string]any{
        "ai-backend":    map[string]string{"from": "todo", "to": "in-progress"},
        "ai-review":     map[string]string{"from": "ai-backend-done", "to": "in-progress"},
        "needs-human":   map[string]string{"from": "ai-qe-done", "to": "in-progress"},
    },
)
```

The `states` map defines label transitions — agents move labels instead of files.

### Adding a New Tracker

Implement the `TrackerAdapter` interface and register it in `buildTracker()` in `cmd/runner/main.go`.

---

## Prompt Building

The `PromptManager` (`internal/strategies/strategies.go`) assembles prompts from multiple sources:

```
┌────────────────────────────────────────┐
│ System Instruction (agent.instruction) │
├────────────────────────────────────────┤
│ Response Contract (how to format)       │
├────────────────────────────────────────┤
│ Task Context (title, description, URL) │
├────────────────────────────────────────┤
│ Memory Context (recent events, handoffs)│
├────────────────────────────────────────┤
│ Skills Reference (agent.skills list)   │
├────────────────────────────────────────┤
│ Environment Context (resolved vars)    │
└────────────────────────────────────────┘
```

### Response Contract

Controls how the CLI agent formats its output:

```json
// AgentConfig.runtime.response_contract
{
  "format": "json",
  "schema": {
    "summary": "string — what was done",
    "files_changed": "string[] — modified files",
    "tests_passed": "boolean"
  }
}
```

### Variable Resolution

`{{variable}}` patterns in prompts resolve from:

1. Agent's runtime environment (`runtime.env` in config)
2. Shell environment variables (`os.Getenv`)
3. Control-plane settings and secrets

### Prompt-Only Mode

When an agent has no tasks, it can run in prompt-only mode — executing its instruction as an autonomous cycle. Enable via `runtime.run_without_tasks=true` — useful for agents that perform continuous analysis or monitoring.

---

## Memory & State

Each agent gets a private SQLite database (`data/agents/{id}/state.db`) with these tables:

### schema.sql

```sql
-- Task execution history
CREATE TABLE runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id TEXT NOT NULL,
    task_id TEXT NOT NULL,
    task_identifier TEXT NOT NULL,
    provider TEXT NOT NULL,
    status TEXT NOT NULL,        -- completed, failed, blocked
    summary TEXT NOT NULL,
    error_text TEXT,
    started_at TEXT NOT NULL,
    finished_at TEXT NOT NULL,
    run_meta TEXT,               -- JSON: tokens, model, session_id
    session_id TEXT
);

-- Cross-agent context handoff
CREATE TABLE handoffs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id TEXT NOT NULL,
    task_identifier TEXT NOT NULL,
    summary TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
);

-- Lifecycle events (for dashboard event log)
CREATE TABLE agent_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id TEXT NOT NULL,
    event_type TEXT NOT NULL,    -- cycle_start, task_start, task_done, etc.
    task_identifier TEXT,
    task_title TEXT,
    payload TEXT,                -- JSON: extra context
    created_at TEXT NOT NULL
);

-- Task cooldowns (prevent rapid retries)
CREATE TABLE cooldowns (
    task_id TEXT PRIMARY KEY,
    cool_until TEXT NOT NULL,
    reason TEXT
);

-- Arbitrary key-value store
CREATE TABLE kv_store (
    key TEXT PRIMARY KEY,
    value TEXT
);
```

### MemoryContext

When building a prompt, the orchestrator injects memory context:

```go
type MemoryContext struct {
    TaskID         string
    RecentEvents   []map[string]any  // Last 10 events
    RecentHandoffs []map[string]any  // Last 5 handoffs
}
```

This context is also available to the CLI tool via environment variables:

- `SUPERVISOR_TASK_JSON` — current task as JSON
- `SUPERVISOR_MEMORY_JSON` — memory context as JSON

---

## Hooks System

Hooks run at specific points in the agent lifecycle:

| Trigger   | When                                | Blocks on Fail?          | Typical Use                                                   |
| --------- | ----------------------------------- | ------------------------ | ------------------------------------------------------------- |
| **pre**   | Before cycle starts                 | Yes (if `abort_on_fail`) | Validate env, check API quota, run pre-commit checks          |
| **post**  | After cycle completes               | No                       | Send Slack notification, update dashboard, trigger deployment |
| **error** | On cycle failure                    | No                       | Log error to external service, create incident ticket         |
| **watch** | During provider execution (spawned) | No                       | Monitor resource usage, heartbeat health check                |

### Hook Types

| Type        | How It Runs                            | Example                            |
| ----------- | -------------------------------------- | ---------------------------------- |
| **command** | `os/exec` in agent's working directory | `./scripts/validate-env.sh`        |
| **webhook** | HTTP POST with JSON body               | `POST https://hooks.slack.com/...` |

### Database Schema

```sql
CREATE TABLE hooks (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    trigger TEXT NOT NULL,       -- pre, post, error, watch
    hook_type TEXT NOT NULL,     -- command, webhook
    command TEXT,
    url TEXT,
    headers_json TEXT,
    timeout INTEGER DEFAULT 30,
    enabled BOOLEAN DEFAULT 1,
    abort_on_fail BOOLEAN DEFAULT 0
);
```

---

## Human-in-the-Loop (Approvals)

When an agent has `require_approval=true` in its config, every task pauses for human approval:

```
Agent picks up task
    │
    ▼
INSERT INTO approvals (status='pending')
    │
    ▼
Notify: Telegram + SSE → dashboard shows approval card
    │
    ▼
Poll every 3s: SELECT status FROM approvals WHERE id=?
    │
    ├─ "approved" → execute task
    ├─ "rejected" → skip task (don't move to done/blocked)
    └─ 10 min timeout → auto-reject
```

The dashboard shows approval cards inline — user clicks Approve or Reject. The API endpoint:

```
POST /api/approvals/:id  { "action": "approved" | "rejected" }
```

---

## Pipelines

Pipelines chain multiple agents sequentially. Each agent's output becomes the next agent's input.

```
Pipeline: "Feature Implementation"
├─ Step 1: planner-agent    (writes design doc)
├─ Step 2: backend-agent    (writes Go code)
├─ Step 3: frontend-agent   (writes React code)
├─ Step 4: review-agent     (code review)
└─ Step 5: qa-agent         (runs tests)
```

### Flow

```
api: POST /api/pipelines/:id/run { task_title, task_description }
    │
    ▼
Create task file in step-1 agent's todo/ directory
    │
    ▼
Step 1 agent picks up task → completes
    │
    ▼
orchestrator.checkAndAdvancePipeline():
    ├─ Read pipeline steps from DB
    ├─ Create task file in next agent's todo/ directory
    │   (includes previous step's summary as context)
    ├─ Update pipeline_runs.current_step
    └─ Notify: "handed off to step-2 agent"
```

Pipeline state in `agentctrl.db`:

```sql
CREATE TABLE pipelines (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    steps_json TEXT NOT NULL,    -- Array of {step, agent_id}
    created_at TEXT
);

CREATE TABLE pipeline_runs (
    id TEXT PRIMARY KEY,
    pipeline_id TEXT NOT NULL,
    status TEXT,                 -- running, completed, failed
    current_step INTEGER,
    task_id TEXT,                -- Current task file path
    updated_at TEXT
);
```

---

## Package Reference

| Package          | Purpose                                   | Key Types                                                                  |
| ---------------- | ----------------------------------------- | -------------------------------------------------------------------------- |
| `cmd/runner`     | Agent executor binary                     | `main.go` — CLI flags, env setup, loop, factories                          |
| `cmd/api`        | REST API binary                           | `router.go` — 40+ endpoints, SSE, GitHub OAuth                             |
| `orchestrator`   | Task lifecycle coordinator                | `Orchestrator`, `RunCycle()`, `RunDiscovery()`, pipeline handoff           |
| `provider`       | CLI/Claude/Noop execution adapters        | `ProviderAdapter` interface, `CliProviderAdapter`, quota detection         |
| `tracker`        | Task discovery from sources               | `TrackerAdapter` interface, `LocalTracker`, `GitHubTracker`, `NoopTracker` |
| `strategies`     | Prompt assembly and contracts             | `PromptManager`, `BuildPrompt()`, response contracts                       |
| `controlplane`   | CRUD for agents, hooks, settings, secrets | `ControlPlane` — reads/writes `agentctrl.db`                               |
| `agentmanager`   | Agent lifecycle (start/stop/install)      | `AgentManager`, `PerformAction()`, runtime inspector                       |
| `hooks`          | Lifecycle hook runner                     | `HookRunner`, `RunPreHooks()`, `RunPostHooks()`, `SpawnWatchHook()`        |
| `memory`         | Per-agent SQLite state                    | `MemoryStore`, runs, handoffs, cooldowns, KV, events                       |
| `config`         | Agent configuration loader                | `AgentConfig`, `LoadAgentConfig()`, `LoadRegistry()`, CLI tools            |
| `models`         | Shared domain types                       | `Task`, `ProviderResult`, `MemoryContext`, `Event`, `Hook`                 |
| `notifications`  | Telegram Bot API                          | `SendTelegramMessage()` — cycle start, completion, panics                  |
| `gitutils`       | Git clone, checkout, commit               | `CloneAndCheckoutRepo()`, branch management                                |
| `cron`           | 5-field cron parser                       | `NextRun(expression, now)` → next time.Time                                |
| `servicemanager` | macOS launchd integration                 | `RenderPlist()`, `Bootstrap()`, `Bootout()`                                |
| `sysinfo`        | System monitoring                         | `GetSystemInfo()` — OS, CPU, RAM, disk, processes                          |
| `session`        | JSON session state files                  | Read/write session.json for agent state                                    |
| `lockfile`       | Atomic file lock                          | `LockFile` — prevents concurrent agent instances                           |
| `legacyimport`   | Legacy folder migration                   | Import old folder-based agent configs                                      |

---

## Database Schema (Control Plane)

The shared `core/data/agentctrl.db`:

```sql
-- Agent configurations
CREATE TABLE agents (
    id TEXT PRIMARY KEY,
    role TEXT,
    provider TEXT DEFAULT 'cli',
    model TEXT,
    instruction TEXT,
    cli_tool TEXT DEFAULT 'opencode',
    cli_binary_path TEXT,
    cli_command_template TEXT,
    enabled INTEGER DEFAULT 1,
    task_source TEXT,         -- JSON
    states TEXT,              -- JSON: label transitions
    runtime TEXT,             -- JSON: env, working_dir, etc.
    launchd TEXT,             -- JSON: mode, cron_expression, etc.
    git_config TEXT,          -- JSON: repo, branch, sync settings
    workflow_config TEXT,     -- JSON
    skills TEXT,              -- JSON array
    rooms TEXT,               -- JSON: room name mappings
    emoji TEXT,
    color TEXT,
    target_repo_dir TEXT,
    timeout_seconds INTEGER DEFAULT 600,
    start_interval_seconds INTEGER DEFAULT 60,
    max_tasks_per_cycle INTEGER DEFAULT 1,
    cooldown_minutes_on_failure INTEGER DEFAULT 60,
    agent_skip_permissions INTEGER DEFAULT 1,
    linear_api_key TEXT,
    linear_team_name TEXT,
    prompt TEXT,
    docs TEXT,
    created_at TEXT,
    updated_at TEXT
);

-- Lifecycle hooks
CREATE TABLE hooks (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    trigger TEXT NOT NULL,    -- pre, post, error, watch
    hook_type TEXT NOT NULL,  -- command, webhook
    command TEXT,
    url TEXT,
    headers_json TEXT,
    timeout INTEGER DEFAULT 30,
    enabled INTEGER DEFAULT 1,
    abort_on_fail INTEGER DEFAULT 0,
    created_at TEXT,
    updated_at TEXT
);

-- Key-value settings (shared by all agents, injected as env vars)
CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT
);

-- Masked secrets (shared by all agents, injected as env vars)
CREATE TABLE secrets (
    key TEXT PRIMARY KEY,
    value TEXT
);

-- Human-in-the-loop approval requests
CREATE TABLE approvals (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    task_id TEXT NOT NULL,
    task_identifier TEXT NOT NULL,
    task_title TEXT,
    status TEXT DEFAULT 'pending',  -- pending, approved, rejected
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Multi-agent pipeline definitions
CREATE TABLE pipelines (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    steps_json TEXT NOT NULL,  -- Array of {step: int, agent_id: string}
    created_at TEXT
);

-- Pipeline execution tracking
CREATE TABLE pipeline_runs (
    id TEXT PRIMARY KEY,
    pipeline_id TEXT NOT NULL,
    status TEXT DEFAULT 'running',
    current_step INTEGER,
    task_id TEXT,
    created_at TEXT,
    updated_at TEXT
);

-- Global run history (aggregated for analytics)
CREATE TABLE runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id TEXT,
    task_identifier TEXT,
    task_title TEXT,
    status TEXT,
    summary TEXT,
    run_meta TEXT,             -- JSON: tokens, model, session_id
    started_at TEXT,
    finished_at TEXT
);
```

---

## CLI Reference

### agent-ctrl (Runner)

```
agent-ctrl [flags]

--agent <id>               Agent ID (required)
--once                     Run one cycle and exit
--list                     List all registered agents
--install                  Create launchd plist and bootstrap
--uninstall                Stop agent and remove plist
--discovery                Run PO discovery cycle
--validate-provider        Run provider smoke test and exit
--provider <type>          Override provider (cli, claude, noop)
--cli-tool <tool>          Override CLI tool (codex, claude, gemini, opencode, copilot)
--registry <path>          Path to registry.json
--log-format <format>      plain (default) or json
```

### agent-api (Server)

```
agent-api [flags]

--port <port>              HTTP port (default: 8080)
```

---

## Configuration Deep Dive

### AgentConfig (complete type)

```go
type AgentConfig struct {
    ID                    string            // Unique agent identifier
    Role                  string            // Human-readable role ("Backend Developer")
    Emoji                 string            // Dashboard emoji
    Color                 string            // Dashboard card color
    Enabled               bool              // Start/stop toggle
    Provider              string            // "cli", "claude", "noop"
    Model                 string            // "sonnet", "haiku", "opus"
    Instruction           string            // System prompt
    CliTool               string            // "codex", "claude", "gemini", "opencode", "copilot"
    CliBinaryPath         string            // Absolute path to CLI binary
    CliCommandTemplate    string            // Override default command template
    Skills                []string          // Skill names to load
    TaskSource            map[string]any    // {type, path/repo/token}
    States                map[string]any    // Label transition map
    Runtime               map[string]any    // {working_dir, env, response_contract, run_without_tasks}
    Launchd               map[string]any    // {mode, cron_expression}
    GitConfig             map[string]any    // {repo, branch, sync settings}
    TargetRepoDir         string            // Working directory for CLI execution
    TimeoutSeconds        int               // CLI execution timeout (default: 600)
    StartIntervalSeconds  int               // Sleep between cycles (default: 60)
    MaxTasksPerCycle      int               // Max tasks per cycle (default: 1)
    CooldownMinutesOnFail int               // Cooldown after failure (default: 60)
}
```

### Prompt Config Block

Agents can override their configuration at runtime using an inline `agentctrl-config` JSON block in their system prompt. The runner extracts this block, parses it, and merges it with the stored config. This allows one-off runs with different settings without modifying the database.

````markdown
You are a backend developer.

```agentctrl-config
{
  "provider": "cli",
  "model": "sonnet",
  "max_tasks_per_cycle": 3,
  "target_repo_dir": "/Users/me/project"
}
```
````

Supported override fields: `provider`, `model`, `instruction`, `target_repo_dir`, `linear_api_key`, `linear_team_name`, `timeout_seconds`, `max_tasks_per_cycle`, `cooldown_minutes_on_failure`, `start_interval_seconds`, `enabled`, `agent_skip_permissions`, `task_source`, `states`, `runtime`, `rooms`, `launchd`.

### CLI Tools Config

`core/data/cli_tools.json`:

```json
[
  {
    "id": "opencode",
    "name": "OpenCode",
    "default_command": "cat \"{prompt_file}\" | opencode run --pure --dangerously-skip-permissions",
    "models_command": "opencode models"
  }
]
```

Fields:
| Field | Purpose |
|---|---|
| `id` | Internal identifier (matches `cli_tool` in AgentConfig) |
| `name` | Display name |
| `default_command` | Command template with `{prompt_file}`, `{model_arg}`, `{model}` |
| `models_command` | Command to list available models (for model discovery in dashboard) |

---

## macOS Integration (launchd)

### Installing an Agent as a Service

```bash
agent-ctrl --agent backend-dev --install
```

This:

1. Generates a `com.agentctrl.backend-dev.plist` in `~/Library/LaunchAgents/`
2. Calls `launchctl bootstrap` to register it
3. Sets `StartInterval` or `StartCalendarInterval` based on agent config

### Uninstalling

```bash
agent-ctrl --agent backend-dev --uninstall
```

Calls `launchctl bootout` and removes the plist. The service manager API is in `internal/servicemanager`.

### Cron Support

Set `launchd.mode=cron` and `launchd.cron_expression="*/5 * * * *"` in the agent config. The runner uses `internal/cron` to calculate the next trigger time.

---

## Development

### Prerequisites

- Go 1.25+
- At least one CLI AI tool installed (Codex, Claude, OpenCode, Gemini, or Copilot)

### Quick Start

```bash
cd core

# Run the API server
go run ./cmd/api --port 8080
# → Agent Control Office ready

# Create an agent (via API)
curl -X POST http://localhost:8080/api/agents \
  -H 'Content-Type: application/json' \
  -d '{"id":"test","role":"Test","provider":"cli","cli_tool":"opencode","enabled":true}'

# Run one cycle
go run ./cmd/runner --agent test --once
```

### Hot-Reload Development

```bash
# Install air
go install github.com/air-verse/air@latest

# Run API with hot-reload (uses .air.toml)
air -- --port 8080
```

### Testing

```bash
make test      # go test -v ./...
make vet       # go vet ./...
make build     # Cross-compile all platforms
```

### Adding a New Internal Package

```bash
mkdir core/internal/mypackage
# Write your code in mypackage.go
# Import in cmd/api/router.go or cmd/runner/main.go:
import "github.com/serifcolakel/agent-control/core/internal/mypackage"
```

---

## Operational Notes

| Scenario               | Behavior                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| **Agent crash**        | Lock file released automatically on next acquisition attempt. Agent restarts cleanly.             |
| **DB locked**          | SetMaxOpenConns(1) + WAL mode. Don't run API + runner simultaneously against the same agent.      |
| **CLI tool missing**   | Pre-flight check catches this. Agent sleeps 60 min, retries. Telegram notification sent.          |
| **API quota exceeded** | Detected as `blocked` (not `failed`). Agent cooldowns the task. Dashboard shows blocked status.   |
| **Run-time panic**     | `recover()` in the runner loop. Logs error, sends Telegram notification, continues to next cycle. |
| **Git clone fails**    | Task continues anyway (working dir defaults to CWD). Error logged, not fatal.                     |
| **Pre-hook blocks**    | Cycle gate returns false. Agent sleeps 60s, retries. No task executed.                            |
| **Approval timeout**   | 10 minutes. Auto-rejects if no response. Task skipped, recorded as blocked.                       |

---

## Dependencies

| Dependency           | Version | Why                                                |
| -------------------- | ------- | -------------------------------------------------- |
| `modernc.org/sqlite` | v1.53.0 | Pure Go SQLite — no CGo, cross-compiles everywhere |

Everything else is Go standard library:

- `net/http` — API server, webhooks
- `database/sql` — SQLite access
- `encoding/json` — JSON serialization
- `os/exec` — CLI tool execution
- `log/slog` — Structured logging
- `flag` — CLI parsing
- `regexp` — Output parsing, config extraction

**Zero CGo. Zero system dependencies. Cross-compile for macOS, Linux, and Windows from any platform.**

---

## License

MIT © [Serif Colakel](https://github.com/serifcolakel)
