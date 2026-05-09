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

# [agent-ctrl] recent context, 2026-05-09 5:04pm GMT+3

Legend: 🎯session 🔴bugfix 🟣feature 🔄refactor ✅change 🔵discovery ⚖️decision 🚨security_alert 🔐security_note
Format: ID TIME TYPE TITLE
Fetch details: get_observations([IDs]) | Search: mem-search skill

Stats: 50 obs (16,061t read) | 495,477t work | 97% savings

### May 4, 2026
S12 Configuration modal extracted from Agent Control + complete button iconification across all modals (May 4 at 1:02 AM)
S13 Info-tip tooltip badges: circular style with hover glow, "?" symbol, Turkish tooltips on all major labels (May 4 at 1:07 AM)
S14 New SVG brand mark asset for navbar logo replacing logo.ico (May 4 at 1:12 AM)
S15 List assigned Linear tasks for user serifcolakel0@gmail.com — retrieved and parsed 50 FON project tasks (May 4 at 1:13 AM)
S19 Debugging and fixing FON-158 failure caused by Gemini CLI crashing with Node.js ESM SyntaxError in the rust-dev agent polling loop (May 4 at 2:43 PM)
S22 find-skills: Discover and install skills for agent-ctrl Tauri v2 migration stack (shadcn, Tailwind v4, TanStack Query, Zustand, TypeScript, Tauri IPC) (May 4 at 3:24 PM)
### May 8, 2026
S23 find-skills: Full skill stack installation for agent-ctrl Tauri v2 + Rust migration from office.py (PyWebView) (May 8 at 9:55 PM)
S24 Migrate office.py Python tool to Tauri cross-platform desktop app with React 19, shadcn, Tailwind v4, Zustand, TanStack Query, RxJS — Phase 0 scaffold complete (May 8 at 9:56 PM)
S25 Biome init + Footer.tsx CSS class alignment with office.py HTML structure in agent-ctrl/desktop (May 8 at 10:23 PM)
### May 9, 2026
288 4:49a 🟣 3D Agent Desk Dashboard — React/shadcn Port from office.py
289 5:05a 🔵 git pull Blocked by Uncommitted Local Changes on feature/tauri-migrations
290 5:22a 🟣 3D Desk View Dashboard Components Implemented
291 " 🔵 Task-02 Board File Still in in-progress Despite Prior Agent Claiming Done
292 " 🔵 agent-ctrl Branch Topology: Tasks 01–04 Fan from feature/tauri-migrations
293 5:23a 🔴 Task-02 Board File Moved and Checklist Corrected
294 " 🔵 Task-02 Done File Already Staged in Git Index from Prior Commit
295 " ✅ tasks/in-progress Directory Removed; Task Board Now Has Three States
296 11:26a 🔵 tracker_github.py Has Hardcoded trigger_states, Linear Has LinearStates Class
297 11:27a 🔵 office.py Agent Control UI Already Has States Fields Wired to Backend
298 " 🔴 runner.py: Fixed DB Path and Improved Tracker State Resolution
299 " 🟣 office.py Agent Control Modal: Added Per-Source Credentials and States JSON Fields
300 " 🟣 office.py JS Fully Wired for New Credential and States Fields; Python Compilation Clean
301 11:30a 🟣 Complete State Management Refactor: office.py + runner.py Shipped
302 11:31a 🟣 GitHubTrackerAdapter: Added Configurable requeue_state for Failed Task Requeueing
303 11:33a 🟣 Prompt-Only Autonomous Agent Mode When No Tracker Tasks Exist
304 11:43a 🔵 Stale Context-Mode Cache Causes Infinite Patch Re-Application Loop
305 11:44a 🔵 runner.py `_load_control_plane_env` Has Graceful Missing-Table Handling
306 4:34p 🔵 DeskTooltip Positioning Bug in 3D Desk Scene
307 " 🔴 DeskTooltip Position-Aware Placement in 3D Desk Scene
308 4:35p 🔵 DeskTooltip Fix Passes Lint and Full Test Suite
309 4:37p 🔵 Agent Form Task Source Schema: local / github / linear
310 4:38p 🔵 office.py Contains Legacy Embedded HTML/JS Agent Control Plane
311 " 🔵 office.py Agent State Engine Architecture
312 " 🔵 office.py Legacy UI Has Same Tooltip Positioning Gap and Missing Task Source
313 4:39p 🟣 office.py Legacy UI Gets Task Source Fields (Parity with Desktop App)
314 " 🔴 office.py task_source Patch Applied and Python Compile Verified
315 4:44p ✅ Biome Init Added to Project
316 " 🔵 agent-ctrl/desktop Has No Linter — TypeScript Only
317 " 🔵 pnpm ERR_PNPM_UNEXPECTED_STORE Blocks Biome Install
318 4:45p 🔵 pnpm Store Conflict Root Cause: No Global store-dir Configured
319 " 🔵 pnpm Install Blocked by DNS/Network Failure on registry.npmjs.org
320 " 🟣 @biomejs/biome 2.4.14 Installed in desktop/
321 4:46p ✅ office.py Footer Simplified — Removed THREAT/CONTACT Sections
322 " ✅ Footer.tsx Health Label Humanized + Layout Refactored
323 4:47p 🔵 desktop lint + tests pass after Footer changes
324 4:48p 🔄 Footer.tsx Restyled to Match office.py CSS Class Structure
325 " ✅ Footer.tsx Right Side Restored: THREAT + CONTACT + UTC
326 4:49p 🔵 Footer CSS Classes Defined Only in office.py — Not in desktop/src/index.css
327 " 🔵 index.css Patch Failed — @layer base Has More Content Than Expected
328 " 🟣 Footer CSS Classes Added to desktop/src/index.css
S26 Biome init + Footer.tsx/index.css aligned to office.py visual style in agent-ctrl/desktop (May 9 at 4:51 PM)
329 4:51p 🔵 Desktop System Monitoring Architecture — Two SystemMonitor Components, Tauri Invoke Commands
330 4:52p 🟣 left/SystemMonitor.tsx Enhanced with ProcessList + NativeServices
331 " 🔄 ProcessList Compacted for Left Panel Fit
332 " 🔄 NativeServices Compacted to Match ProcessList Density
333 4:53p 🔄 Left Panel Density Pass — Sessions.tsx Compacted
334 " 🔵 DeskScene.tsx — CSS 3D Agent Desk Cluster with Fallback States
335 " 🔵 Two Parallel 3D Rendering Implementations — CSS 3D (DeskScene) and WebGL (Office/R3F)
336 4:54p 🟣 Workstation Monitor Upgraded to 4-Line Display with Rich Agent Context
337 " 🟣 DeskTooltip Enhanced with ROOM, Last Log Entry, and Wider Panel

Access 495k tokens of past work via get_observations([IDs]) or mem-search skill.
</claude-mem-context>
