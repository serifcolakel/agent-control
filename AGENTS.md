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

## Skills

Skills are reusable units of work that can be invoked by agents. They should be designed to be composable and configurable through prompts and settings.

List of skills to implement:

- `angular-rxjs-patterns`: best practices for using RxJS in Angular applications.
- `calling-rust-from-tauri-frontend`: techniques for invoking Rust functions from a Tauri frontend.
- `find-skills`: discover and install skills for the agent-ctrl Tauri migration stack.
- `frontend-design`: principles and patterns for designing user interfaces in the agent control plane.
- `grill-me`: a skill for testing and debugging agent behavior with custom prompts and scenarios.
- `grill-with-docs`: a skill for testing agent behavior using provided documentation as context.
- `improve-codebase-architecture`: a skill for analyzing and suggesting improvements to the codebase architecture.
- `rxjs-like-a-pro`: advanced techniques for using RxJS effectively in complex applications.
- `shadcn`: a skill for integrating and using the shadcn component library in the Tauri desktop app.
- `tailwind-v4-shadcn`: best practices for using Tailwind CSS v4 with the shadcn component library in the Tauri desktop app.
- `tanstack-query-best-practices`: best practices for using TanStack Query effectively in the Tauri desktop app, including caching strategies, error handling, and performance optimization.
- `tauri-v2`: a skill for working with Tauri v2, including new features, migration tips, and common pitfalls.
- `tdd`: a skill for applying Test-Driven Development principles in the agent control plane codebase, including writing effective tests and maintaining test coverage.
- `to-prd`: a skill for preparing code and features for production release, including final testing, documentation, and deployment steps.
- `typescript-advanced-types`: a skill for using advanced TypeScript types and features to improve type safety and developer experience in the Tauri desktop app.
- `vercel-react-best-practices`: best practices for deploying React applications on Vercel, including performance optimization, serverless functions, and environment variable management.
- `zustand`: a skill for using the Zustand state management library effectively in the Tauri desktop app, including state organization, middleware, and integration with React components.

<claude-mem-context>
# Memory Context

# [agent-ctrl] recent context, 2026-05-09 7:02pm GMT+3

Legend: 🎯session 🔴bugfix 🟣feature 🔄refactor ✅change 🔵discovery ⚖️decision 🚨security_alert 🔐security_note
Format: ID TIME TYPE TITLE
Fetch details: get_observations([IDs]) | Search: mem-search skill

Stats: 50 obs (22,141t read) | 509,816t work | 96% savings

### May 4, 2026
S15 List assigned Linear tasks for user serifcolakel0@gmail.com — retrieved and parsed 50 FON project tasks (May 4 at 1:13 AM)
S19 Debugging and fixing FON-158 failure caused by Gemini CLI crashing with Node.js ESM SyntaxError in the rust-dev agent polling loop (May 4 at 2:43 PM)
S22 find-skills: Discover and install skills for agent-ctrl Tauri v2 migration stack (shadcn, Tailwind v4, TanStack Query, Zustand, TypeScript, Tauri IPC) (May 4 at 3:24 PM)
### May 8, 2026
S23 find-skills: Full skill stack installation for agent-ctrl Tauri v2 + Rust migration from office.py (PyWebView) (May 8 at 9:55 PM)
S24 Migrate office.py Python tool to Tauri cross-platform desktop app with React 19, shadcn, Tailwind v4, Zustand, TanStack Query, RxJS — Phase 0 scaffold complete (May 8 at 9:56 PM)
S25 Biome init + Footer.tsx CSS class alignment with office.py HTML structure in agent-ctrl/desktop (May 8 at 10:23 PM)
### May 9, 2026
S26 Biome init + Footer.tsx/index.css aligned to office.py visual style in agent-ctrl/desktop (May 9 at 4:48 PM)
S27 Engine logic extraction from Python to prompt-driven management — remove business logic from engine/ Python files, convert office.py legacy UI to desktop/, enable full management via desktop/ and stored prompts (May 9 at 4:51 PM)
360 6:38p 🔄 orchestrator.py Telegram Notifications — Remaining Turkish Strings Replaced with English
361 " 🔄 orchestrator.py run_discovery() — Hardcoded Turkish Task Description Replaced with agent_config["instruction"]
362 " 🔄 runner.py GitHub Tracker Factory — Hardcoded Default Label States Removed
363 6:39p 🟣 desktop/ AgentForm Schema — GitHub State Labels and Token Fields Added for Explicit Configuration
364 " 🟣 buildAgentPayload() Rewritten — GitHub States, Token, and Linear API Key Now User-Configured via Form
365 " 🟣 AgentForm.tsx — GitHub State Labels and Linear API Key Round-Trip Hydration Completed
366 6:40p 🟣 TaskSourceSelect.tsx — GitHub Label Workflow UI and Linear API Key Input Rendered in Desktop Form
367 " 🔵 Post-Refactor Validation — TypeScript and Python Both Pass Clean After Logic Extraction
S28 Engine logic extraction complete — CLAUDE.md architecture documentation written to codify the prompt-driven design principles for all future development (May 9 at 6:40 PM)
S29 Complete engine logic extraction from Python to prompt-driven architecture — full changelog documented in Turkish for the team (May 9 at 6:43 PM)
368 6:44p 🔵 agent-ctrl Hard-coded Values Investigation Before Prompt-Driven Refactor
369 " 🔵 Prompt-Config Injection Mechanism Already Exists in runner.py
370 6:45p 🟣 PromptManager Extended with Config-Driven Runtime Helpers
371 " 🔄 Orchestrator Hard-coded Strings Replaced with PromptManager Calls
372 " 🔄 runner.py validate_provider_once() Hard-coded Prompt and Exit Logic Replaced
373 6:46p 🔄 ClaudeProviderAdapter Removes Hard-coded JSON Schema and Status Constraints
374 " 🔄 OpenAI and CLI Providers Stripped of Hard-coded Schemas and Status Strings
375 " 🔄 NoopProvider Cleared and Full Refactor Verified with Zero Compile Errors
376 6:47p 🔵 LocalTrackerAdapter move_after_result() Still Has Hard-coded Status Comparisons
377 " 🔵 Both Tracker Adapters Still Use Hard-coded "success"/"blocked"/"failed" Status Comparisons
378 " 🔄 LocalTrackerAdapter Routing and Handoff Made Config-Driven via States Dict
379 6:48p 🔄 LinearTrackerAdapter Simplified: Status-based Routing and Hard-coded Handoff Template Removed
380 " 🔵 Post-Refactor Scan Finds Two Remaining Hard-coded Status Checks
381 " 🔴 tracker_github.py move_after_result() Confirmed as Last Remaining Hard-coded Status Check
382 6:51p 🔄 ProviderResult Dataclass Restructured: blockers/next_action Removed, payload Dict Added
383 " 🔄 Cascade Updates to memory.py and orchestrator.py After ProviderResult Model Change
384 " 🔄 Provider Adapters Updated to Use ProviderResult.payload Instead of blockers/next_action
385 " 🔄 OpenAI and CLI Providers Migrated to ProviderResult.payload Pattern
386 " 🔄 Full Refactor Completed: runner.py, tracker_github.py, and office.py Final Updates
387 6:52p 🔵 Zero Remaining blockers/next_action References — Full Compile Passes Clean
388 6:53p 🔵 Final Architecture Verification: Prompt-Driven Pipeline Fully Wired
389 " ⚖️ Provider Status Now Derived from Exit Code, Not Payload JSON
390 6:54p ⚖️ PromptManager Policy Methods Removed from Orchestrator; Binary "completed"/"failed" Adopted as Canonical Status
391 " 🔄 Four PromptManager Policy Methods Removed from strategies.py; Final State Verified Clean
392 " 🔵 Python Sidecar Removal Scope Analysis — Issue #13 Blocked
393 " ⚖️ Python Sidecar Removal Must Be Decomposed Into Sub-Issues
394 6:55p 🔵 Full Sidecar.rs Implementation — Python Spawn, Port Detection, TCP Health Probe
395 " 🔵 office_api.rs Fully Coupled to Sidecar Port via sidecar_base_url()
396 " 🔵 lib.rs AppState Structure — Sidecar Mutex Is the Central State Coupling Point
397 " 🔵 SQLite Usage Spans Python Layer Only — Rust Side Has No Direct DB Access
398 " 🔵 8 Open po-ready Issues — Issue #13 Also Labeled in-progress; Issue #12 Is Direct Prerequisite
399 6:56p 🔵 GitHub Auth — GITHUB_TOKEN PAT Blocks Write Operations; Keyring OAuth Token Has repo Scope
400 " 🔵 Cargo.toml — reqwest Already Present; No rusqlite/sqlx; tauri-plugin-shell Required for Sidecar
401 " 🔵 blocked Label Does Not Exist in agent-control Repository
402 " 🔵 Confirmed Python API Surface — office.py HTTP Routes That Must Be Migrated to Rust
403 6:57p ✅ blocked Label Created and Applied to Issue #13 — Session Concluded Without Code Changes
404 " 🔵 Python Sidecar Removal Blocked — Scope Too Wide for Single PR
405 " ⚖️ Python Sidecar Removal Must Be Split Into Sub-Issues
406 6:58p 🔵 GitHub PAT Blocks GraphQL Label Mutations — Read-Only Token Active
407 " 🔵 Complete office_api.rs API Surface Mapped — Five Python HTTP Endpoints Consumed
408 " 🔵 Cargo.toml Dependency Map for desktop/src-tauri
409 " 🔵 tauri-v2 and rust-async-patterns Skills Not Installed Locally

Access 510k tokens of past work via get_observations([IDs]) or mem-search skill.
</claude-mem-context>
