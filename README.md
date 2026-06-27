# Agent Control

Agent Control is a local control plane for running configurable AI agents against software delivery tasks. It provides a browser-based operations console, agent lifecycle management, task-source adapters, prompt editing, runtime inspection, and CLI provider execution for tools such as OpenCode, Codex, Claude, and Gemini.

The project exists to replace duplicated per-agent scripts with one unified, dynamic runtime. Agents are configured through the control plane, then executed by the shared `engine/` package.

## What It Does

- Defines multiple agents from one shared configuration model.
- Runs agents continuously or once on demand.
- Connects agents to task sources:
  - GitHub
  - local task folders
- Executes work through provider adapters:
  - generic CLI commands
  - Claude
  - noop/testing provider
- Manages macOS `launchd` services for native background execution.
- Stores runtime state in SQLite databases per agent.
- Shows live agent status, events, logs, cooldowns, lock files, and runtime metadata in `office.py`.
- Provides a Prompt Editor with reusable suggestions and optional OpenRouter-powered prompt improvement.

## Repository Layout

```text
.
├── office.py              # Browser UI + HTTP API control plane
├── runner.py              # Agent runtime entrypoint
├── engine/                # Shared engine package
│   ├── config.py          # Agent config loading
│   ├── control_plane.py   # Agent/settings/secrets/prompt management
│   ├── orchestrator.py    # Task cycle orchestration
│   ├── provider_*.py      # LLM / CLI provider adapters
│   ├── tracker_*.py       # GitHub and local task adapters
│   ├── launchd.py         # macOS launchd helpers
│   ├── plist.py           # plist rendering
│   └── prompts/           # Default prompt files
├── assets/                # UI assets (CSS, JS, icons)
├── templates/             # UI HTML templates
├── data/                  # Runtime agent data
├── references/            # Reference implementations / legacy material
├── registry.json          # Legacy-compatible agent registry
└── ARCHITECTURE.md        # Architecture notes
```

## Requirements

- macOS for native `launchd` service management.
- Python 3.11+.
- Optional CLI tools depending on selected provider:
  - `opencode`
  - `codex`
  - `claude`
  - `gemini`
  - `gh`
  - `git`
- Optional API keys:
  - `LINEAR_API_KEY`
  - `GITHUB_TOKEN`
  - `OPENROUTER_API_KEY`
  - `TELEGRAM_BOT_TOKEN`
  - `TELEGRAM_CHAT_ID`

The core engine has no third-party Python dependencies in `engine/pyproject.toml`.

## Running the Desktop UI

Start the Tauri shell from the desktop app:

```bash
cd desktop
pnpm tauri dev
```

The desktop shell uses Rust Tauri commands (`invoke`) for control-plane, runtime, and system APIs while preserving the same control surfaces as the legacy browser UI:

- agent control plane
- configuration modal for runtime settings and secrets
- prompt editor
- runtime inspector
- live event stream
- agent dossier modals
- service lifecycle actions

Service lifecycle is handled in Rust. launchd uses the desktop binary with:

- `--agent-service <agent_id>`
- `--agent-service=<agent_id>`
- optional `--once` for one-cycle execution
- `--once` returns non-zero exit code when the cycle fails
- daemon interval is resolved per loop from:
  - `launchd.start_interval`
  - `start_interval_seconds`
  - default `10s`
- optional explicit root override: `AGENT_CTRL_ROOT=/absolute/path/to/agent-ctrl`

For the legacy browser server fallback during the migration, keep using:

```bash
python3 office.py
```

Open:

```text
http://localhost:8080
```

`office.py` also includes a lightweight auto-reloader. Set this to disable it:

```bash
AGENT_CTRL_AUTO_RELOAD=0 python3 office.py
```

## Running Agents (Rust-first)

Run one cycle via desktop binary service mode:

```bash
cd desktop
cargo run --manifest-path src-tauri/Cargo.toml -- --agent-service dev --once
```

Run continuously:

```bash
cd desktop
cargo run --manifest-path src-tauri/Cargo.toml -- --agent-service dev
```

Install a macOS `launchd` service from the desktop UI (`Install` action) or via Rust command wiring used by the UI.

## Running Agents (Legacy Python)

List configured agents:

```bash
python3 runner.py --list
```

Run one cycle:

```bash
python3 runner.py --agent dev --once
```

Run continuously:

```bash
python3 runner.py --agent dev
```

Install an agent as a macOS `launchd` service:

```bash
python3 runner.py --agent dev --install
```

Uninstall it:

```bash
python3 runner.py --agent dev --uninstall
```

Use a custom registry path:

```bash
python3 runner.py --registry /path/to/registry.json --agent dev --once
```

## Agent Configuration

Agents can be created and edited from the Office UI. Configuration is stored DB-first by the control plane, with `registry.json` kept as a compatibility layer for legacy flows.

Important agent fields:

- `id`: stable agent identifier.
- `role`: human-readable role name.
- `provider`: provider adapter, usually `cli`.
- `model`: model name passed to the CLI/provider.
- `working_dir`: target repository or project directory.
- `task_source`: `linear`, `github`, or `local`.
- `runtime.env`: environment variables injected into the runner.
- `runtime.secrets`: secret key/value entries.
- `prompt`: agent instruction text stored in `engine/prompts/`.

For CLI providers, the command template must include:

```text
{prompt_file}
```

Example OpenCode command:

```bash
/bin/cat {prompt_file} | /opt/homebrew/bin/opencode run --pure --dangerously-skip-permissions
```

Example Codex command:

```bash
/bin/cat "{prompt_file}" | "/Users/serifcolakel/.nvm/versions/node/v23.3.0/bin/codex" exec {model_arg} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -
```

`model_arg` is expanded as provider-specific model flags, for example:

```text
-m gpt-5.3-codex
```

## Runtime Data

Agent runtime data lives under `data/agents/<agent_id>/` unless overridden by config.

Typical files:

- `state.db`: runs, handoffs, cooldowns, events, and key/value runtime state.
- `.lock`: active run lock file.
- logs: service and agent execution logs.
- task folders: local task-source files.

The Runtime Inspector in the Office UI reads this data directly, so you can inspect DB table counts, recent events, and lock-file content without opening files manually.

## Task Flow

At a high level, the Rust task pipeline performs this cycle:

1. Load agent config.
2. Build the tracker adapter.
3. Build the provider adapter.
4. Fetch eligible tasks.
5. Generate the agent prompt.
6. Execute the provider.
7. Parse provider output.
8. Save run state, handoff data, logs, and runtime metadata.
9. Update the task source when configured.
10. Apply cooldowns for blocked or failed tasks.

The orchestrator distinguishes:

- `success`: task completed.
- `blocked`: task could not complete due to environment, credentials, permissions, or external constraints.
- `failed`: provider/runtime error.

## Prompt Editor

The Prompt Editor supports:

- editing agent prompt text
- loading existing prompt files
- reusable prompt suggestions
- saving custom suggestions
- optional OpenRouter-based prompt improvement
- custom improvement instructions

OpenRouter defaults to `openrouter/auto` when configured.

## Development Notes

Compile-check the Python files after edits:

```bash
python3 -m compileall office.py runner.py engine
```

The project intentionally keeps the runtime consolidated under `engine/`. Avoid reintroducing duplicate agent-specific Python module trees; add behavior through shared adapters, config, or orchestrator hooks.

## Security Notes

- Secrets are managed as key/value entries from the Configuration modal.
- Default secret keys are locked in the UI; values are editable.
- Do not commit real API keys, tokens, or generated runtime databases.
- CLI providers may run with broad filesystem permissions depending on command flags. Keep `working_dir` and command templates explicit.

## Current Status

Agent Control is an early `v0.1` local operations console. The browser server (`office.py`) and Python runtime remain available, while the desktop shell is now Rust-first for UI command handling and service execution.
