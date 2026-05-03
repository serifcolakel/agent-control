# Agent Control Roadmap

This roadmap defines the next engineering steps for Agent Control. The goal is to move from the current Python-first local control plane to a low-resource, cross-platform desktop application with a Rust/Go core and a complete Tauri UI.

## Current Baseline

Working today:

- Python-based agent runtime through `runner.py`.
- Browser control plane through `office.py`.
- Unified shared engine under `engine/`.
- Linear task source.
- OpenCode CLI provider.
- Codex CLI provider.
- Telegram notifications.
- Runtime settings and secrets management.
- Runtime Inspector for agent DBs, lock files, runs, handoffs, events, and cooldowns.
- Prompt Editor with reusable suggestions and optional OpenRouter improvement.
- macOS `launchd` service management.

Known gaps:

- `office.py` is still the primary UI and API surface.
- Desktop/Tauri app does not yet cover every `office.py` feature.
- Python remains the main runtime.
- Windows and Linux service/process support is not implemented end-to-end.
- Claude CLI, Gemini CLI, local task, and GitHub task flows still need structured validation.
- Voice command control is not implemented.

## Product Direction

Agent Control should become a desktop operations console for managing autonomous SDLC agents.

The target product should:

- run as a native desktop app
- consume low memory and CPU
- manage local system processes safely
- support macOS, Windows, and Linux
- run multiple configurable agents
- support Linear, GitHub, and local task sources
- support multiple CLI providers
- expose runtime state clearly
- allow full operation by UI and voice command
- keep secrets local
- avoid duplicated per-agent script trees

## Phase 1: Stabilize Python Runtime

Purpose: make the existing Python runtime reliable before porting core behavior.

Deliverables:

- Validate Claude CLI execution through the Python provider layer.
- Validate Gemini CLI execution through the Python provider layer.
- Keep OpenCode and Codex as the known-good CLI baselines.
- Standardize CLI command templates for:
  - OpenCode
  - Codex
  - Claude
  - Gemini
- Ensure every CLI command supports non-interactive execution.
- Ensure every CLI command includes `{prompt_file}` validation.
- Capture provider runtime metadata where available:
  - session id
  - workdir
  - model
  - provider
  - sandbox/approval mode
  - command exit code
- Improve provider cleanup so child processes never remain after success, failure, or timeout.
- Add a provider test panel or command for one-shot provider validation.

Exit criteria:

- OpenCode, Codex, Claude, and Gemini can each run a simple local validation task from Python.
- Failed or blocked CLI runs return structured status.
- No CLI process remains after a completed or failed task.

## Phase 2: Validate Task Sources

Purpose: make task-source behavior consistent before desktop migration.

Deliverables:

- Validate local task folder flow end-to-end.
- Validate GitHub task flow end-to-end.
- Keep Linear as the known-good task source.
- Standardize task preview behavior for all sources.
- Standardize task lifecycle states for all sources:
  - eligible
  - in progress
  - done
  - blocked
  - failed
- Ensure local task files can preserve run metadata and handoff output.
- Ensure GitHub issue/PR tasks can receive comments or handoff summaries.
- Ensure tracker failures do not mark provider execution as success.

Exit criteria:

- Linear, GitHub, and local task sources can each run at least one complete agent cycle.
- Dashboard task preview works for all task sources.
- Blocked task behavior is consistent across sources.

## Phase 3: Complete Office UI Feature Inventory

Purpose: define exactly what must be migrated from `office.py` into the desktop app.

Deliverables:

- Create a complete feature inventory of `office.py`.
- Mark each feature as:
  - keep
  - redesign
  - remove
  - move to core
- Document all Office API endpoints.
- Document all UI panels and modals:
  - dashboard
  - agent dossier
  - control plane
  - configuration
  - prompt editor
  - runtime inspector
  - folder picker
  - event log
  - system/process monitor
- Define state models needed by the Tauri frontend.
- Define event stream contracts needed by the Tauri frontend.

Exit criteria:

- No `office.py` feature is unknown or missing from the migration checklist.
- The desktop app has a clear parity target.

## Phase 4: Rust/Go Core Design

Purpose: move core runtime responsibilities out of Python.

Preferred direction:

- Rust core for process control, filesystem access, SQLite, service management, and Tauri integration.
- Go is acceptable for agent runtime services if concurrency and packaging become simpler there.
- The final desktop application should be Tauri-based.

Core responsibilities:

- agent registry/config model
- runtime settings and secrets
- task-source adapters
- provider execution
- process lifecycle management
- log/event collection
- SQLite state management
- lock/cooldown handling
- service installation
- cross-platform filesystem access
- secure command execution

Deliverables:

- Define Rust/Go module boundaries.
- Define SQLite schema ownership.
- Define config migration path from current Python DB/registry.
- Define provider execution abstraction.
- Define tracker abstraction.
- Define event bus abstraction.
- Define service abstraction:
  - macOS `launchd`
  - Windows Service or Task Scheduler
  - Linux `systemd`
- Define migration strategy for existing agent configs.

Exit criteria:

- A technical design exists for replacing the Python runtime.
- The design supports macOS, Windows, and Linux from the start.

## Phase 5: Tauri Desktop App

Purpose: replace the browser-served `office.py` experience with a native desktop console.

Deliverables:

- Port all required `office.py` features into Tauri.
- Implement a native dashboard shell.
- Implement agent cards and dossier modal.
- Implement Control Plane.
- Implement Configuration modal.
- Implement Prompt Editor.
- Implement Runtime Inspector.
- Implement provider test UI.
- Implement task-source test UI.
- Implement service lifecycle controls.
- Implement local folder picker with native dialogs.
- Implement live events through Tauri events or a local event bus.
- Keep memory and CPU usage low.

Exit criteria:

- The desktop app can fully replace `office.py` for daily usage.
- Agent creation, editing, running, inspection, and service control work from Tauri.

## Phase 6: Cross-Platform Service Support

Purpose: make Agent Control usable beyond macOS.

Deliverables:

- macOS:
  - keep and harden `launchd` support
- Windows:
  - evaluate Windows Service vs Task Scheduler
  - implement install/start/stop/restart/uninstall
- Linux:
  - implement `systemd` unit generation and lifecycle control
- Normalize service status reporting across platforms.
- Normalize log file paths across platforms.
- Normalize runtime data paths across platforms.

Exit criteria:

- One agent can be installed, started, stopped, restarted, and uninstalled on macOS, Windows, and Linux.
- The dashboard can show service status consistently on all platforms.

## Phase 7: Voice Command Control

Purpose: allow the full system to be controlled by voice.

Target capabilities:

- open Control Plane
- create an agent
- edit an agent
- start/stop/restart an agent
- run an agent once
- clear cooldown
- open Runtime Inspector
- open Prompt Editor
- switch active task source
- test provider
- test notifications
- summarize current agent state
- explain blocked tasks

Deliverables:

- Define voice intent schema.
- Define safe confirmation rules for destructive actions.
- Add speech-to-text provider abstraction.
- Add command router.
- Add UI feedback for recognized command and action result.
- Add keyboard-accessible fallback for every voice action.

Exit criteria:

- Common dashboard and agent lifecycle actions can be completed by voice.
- Destructive actions require confirmation.

## Phase 8: Packaging and Distribution

Purpose: make the app installable and maintainable.

Deliverables:

- Tauri build pipeline.
- macOS app bundle.
- Windows installer.
- Linux package target.
- Signed/notarized macOS path if needed.
- Config/data migration tool.
- First-run setup wizard.
- Provider binary detection.
- Health check screen.

Exit criteria:

- A user can install Agent Control, configure a provider, create an agent, and run a task without using the terminal.

## Near-Term Task List

1. Test Claude CLI through the current Python `cli` provider.
2. Test Gemini CLI through the current Python `cli` provider.
3. Add a provider validation action in the UI.
4. Validate local task folder flow.
5. Validate GitHub task flow.
6. Create an `office.py` feature parity checklist for Tauri.
7. Draft Rust/Go core architecture.
8. Start Tauri migration with dashboard shell and Runtime Inspector.
9. Add voice command architecture proposal.
10. Define cross-platform service abstraction.

## Non-Goals for Now

- Cloud-hosted multi-user control plane.
- Remote agent fleet management.
- Full SaaS authentication.
- Replacing Linear/GitHub with a custom task system.
- Running untrusted provider commands without explicit user configuration.

## Guiding Principles

- Keep one shared runtime model.
- Avoid duplicated agent folders and script trees.
- Keep secrets local.
- Prefer structured runtime state over log parsing.
- Keep provider commands explicit and inspectable.
- Treat blocked tasks as first-class outcomes.
- Design for cross-platform behavior early.
- Keep the desktop app lightweight.
