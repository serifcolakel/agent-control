# agent-ctrl Architecture

This repository operates as a single-package structure: `engine/`.

## High-level Flow

1. `office.py`:
   - Dashboard + HTTP API layer.
   - Uses `engine.control_plane.ControlPlane` for operations like Agent CRUD, prompt management, and task listing.
   - Uses `engine.launchd` and `engine.plist` for service lifecycle management (`install/start/stop/restart`).

2. `runner.py`:
   - Starts the execution loop for each agent (`--once` or continuous loop).
   - Config loading: `engine.config`.
   - Tracker selection: `engine.tracker_*`.
   - Provider selection: `engine.provider_*`.
   - Orchestration: `engine.orchestrator.Orchestrator`.

3. `engine.orchestrator`:
   - Task retrieval, prompt generation, provider execution, and result processing.
   - State/memory persistence: `engine.memory`.
   - Task lifecycle management: tracker adapters.

## Core Modules

- `engine/config.py`: `registry.json` based agent config model and environment override loader.
- `engine/control_plane.py`: Dashboard control-plane (DB + registry sync + prompt/settings/secrets).
- `engine/orchestrator.py`: Agent execution cycle orchestrator.
- `engine/provider_*.py`: LLM/CLI execution adapters (`cli`, `claude`, `noop`).
- `engine/tracker_*.py`: Task source adapters (`github`, `local`).
- `engine/plist.py`, `engine/launchd.py`: macOS launchd service generation and management.
- `engine/office_registry.py`: Agent list projection for the Office dashboard view.
- `engine/legacy_import.py`: Agent configuration import converter from legacy directory/env layouts.

## Runtime Data Layout

- `registry.json`: Agent definitions (source of truth, synchronized with the control-plane).
- `engine/data/agentctrl.db`: Control-plane database (agents/meta/settings/secrets).
- `engine/prompts/<agent>.md`: Agent prompt files.
- Agent runtime paths (lock/log/db/tasks) are configured under `registry.json -> runtime`.

## Design Decisions (Current)

- `agent_ctrl/` has been removed.
- No duplicate modules; all runtime and control-plane responsibilities are consolidated under `engine/`.
