# AGENTS.md

@/Users/serifcolakel/.codex/RTK.md

## Project

Agent Control is a local operations console and runtime for configurable AI agents. The current implementation is Python-first:

- `office.py`: browser UI, HTTP API, control plane, runtime inspector, prompt editor.
- `runner.py`: agent runtime entrypoint.
- `engine/`: shared runtime package for config, orchestration, providers, trackers, memory, notifications, launchd, and plist handling.

The long-term direction is documented in `ROADMAP.md`: migrate the full `office.py` feature set to a Tauri desktop app backed by a Rust/Go core, with macOS, Windows, and Linux support.

## Current Architecture Rules

- Keep the runtime unified under `engine/`.
- Do not recreate duplicated per-agent Python module trees.
- Prefer shared adapters and config-driven behavior over agent-specific scripts.
- Treat `registry.json` as legacy compatibility; the control plane is DB-first where implemented.
- Runtime state should be structured in SQLite and model objects, not inferred from logs when a better source exists.
- Logs are useful for display and diagnostics, but should not be the primary state contract.

## Important Files

- `README.md`: project overview and usage.
- `ROADMAP.md`: future work and migration phases.
- `ARCHITECTURE.md`: architecture notes.
- `office.py`: current UI/API implementation.
- `runner.py`: agent process loop.
- `engine/control_plane.py`: agent/settings/secrets/prompt management.
- `engine/orchestrator.py`: task cycle execution.
- `engine/provider_cli.py`: generic CLI provider.
- `engine/tracker_linear.py`: Linear task source.
- `engine/tracker_github.py`: GitHub task source.
- `engine/tracker_local.py`: local task folder source.
- `engine/prompts/`: default prompt files.
- `data/agents/<agent_id>/state.db`: runtime state per agent.

## Development Workflow

Use focused, low-blast-radius changes. This project is actively evolving, so avoid unrelated rewrites.

Before editing:

- Inspect the relevant local code first.
- Check existing naming and UI patterns before adding new UI.
- Preserve user changes in the working tree.

After Python edits:

```bash
python3 -m compileall office.py runner.py engine
```

For narrow edits, compile only the touched files if faster:

```bash
python3 -m compileall office.py
```

## UI Guidelines

The current UI is a dense operations console, not a marketing page.

- Keep controls compact and scannable.
- Use icons in action buttons.
- Prefer modals for heavy/secondary tools:
  - Control Plane
  - Configuration
  - Prompt Editor
  - Runtime Inspector
- Keep text inside buttons short.
- Avoid adding large decorative sections.
- Tooltip/info icons should use `assets/info-badge.svg`.
- Header logo should use `assets/logo.ico`.

## Provider Rules

CLI provider commands must include:

```text
{prompt_file}
```

Provider commands should be non-interactive where possible:

- `CI=1`
- `GIT_TERMINAL_PROMPT=0`
- `GH_PROMPT_DISABLED=1`

Known provider priorities:

1. OpenCode and Codex currently work and are the baseline.
2. Claude CLI and Gemini CLI need validation through the Python provider layer.
3. Provider runs should capture available runtime metadata such as session id, workdir, model, provider, sandbox, approval mode, and exit code.
4. CLI child processes must be cleaned up after success, failure, or timeout.

## Task Source Rules

Current baseline:

- Linear works.
- Local task folder flow needs end-to-end validation.
- GitHub task flow needs end-to-end validation.

Do not mark a provider run as `success` if tracker updates fail in a way that prevents the required workflow from completing. Use `blocked` for environment, credential, permission, or external-system constraints.

## Git Workflow Safety

Agents operating on target repositories must not stage unrelated user changes.

Prompt/runtime rules should enforce:

- Do not use global `git add -A`.
- Check `git status --porcelain` before staging.
- Stage only files changed for the current task.
- Do not revert or reset unrelated work.
- If no task-relevant files are staged, do not commit.
- Treat `.git/index.lock: Operation not permitted` as an environment blocker.

## Runtime Data

Agent runtime state usually lives under:

```text
data/agents/<agent_id>/
```

Common files:

- `state.db`
- `.lock`
- log files
- local task files

The Runtime Inspector should make these visible without requiring manual file inspection.

## Notifications

Telegram notifications are supported through:

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_CHAT_ID`

Secrets should be read from configured secrets/runtime env where available, not only from the parent shell.

## Roadmap Priorities

Near-term priorities:

1. Validate Claude CLI provider execution.
2. Validate Gemini CLI provider execution.
3. Validate local task source.
4. Validate GitHub task source.
5. Create a full `office.py` feature parity checklist for Tauri.
6. Design the Rust/Go core boundaries.
7. Begin Tauri desktop migration.
8. Add voice command architecture.
9. Add cross-platform service support for Windows and Linux.

## Communication

When reporting work:

- Be concise.
- Mention changed files.
- Mention verification commands.
- State blockers directly.
