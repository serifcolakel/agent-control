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

# [agent-ctrl] recent context, 2026-05-08 10:33pm GMT+3

Legend: 🎯session 🔴bugfix 🟣feature 🔄refactor ✅change 🔵discovery ⚖️decision 🚨security_alert 🔐security_note
Format: ID TIME TYPE TITLE
Fetch details: get_observations([IDs]) | Search: mem-search skill

Stats: 50 obs (14,156t read) | 161,911t work | 91% savings

### May 4, 2026

S10 Fix RESET button (non-functional) + header button improvements with icons and meaningful names (May 4 at 12:01 AM)
S11 Editable system instruction for OpenRouter AI prompt improvement + full Prompt Editor UX overhaul (May 4 at 12:22 AM)
S12 Configuration modal extracted from Agent Control + complete button iconification across all modals (May 4 at 1:02 AM)
S13 Info-tip tooltip badges: circular style with hover glow, "?" symbol, Turkish tooltips on all major labels (May 4 at 1:07 AM)
S14 New SVG brand mark asset for navbar logo replacing logo.ico (May 4 at 1:12 AM)
S15 List assigned Linear tasks for user serifcolakel0@gmail.com — retrieved and parsed 50 FON project tasks (May 4 at 1:13 AM)
S19 Debugging and fixing FON-158 failure caused by Gemini CLI crashing with Node.js ESM SyntaxError in the rust-dev agent polling loop (May 4 at 2:43 PM)
S22 find-skills: Discover and install skills for agent-ctrl Tauri v2 migration stack (shadcn, Tailwind v4, TanStack Query, Zustand, TypeScript, Tauri IPC) (May 4 at 3:24 PM)

### May 8, 2026

S23 find-skills: Full skill stack installation for agent-ctrl Tauri v2 + Rust migration from office.py (PyWebView) (May 8 at 9:55 PM)
221 10:10p ⚖️ Tauri Migration Task Plan: Phase 0 Bootstrap
222 " ⚖️ Python Sidecar Architecture for Tauri Integration
223 " ⚖️ Data Layer: TanStack Query Hooks + RxJS SSE Streams
224 " ⚖️ Desktop Layout Shell: Resizable Grid with Persistent State
225 " ⚖️ Dashboard Surfaces: System Monitor, Agent State, Event Log, Music Widget
226 " ⚖️ 3D Viewport with react-three-fiber, Avatar, and Post-Processing
227 10:11p ⚖️ Full 8-Phase Migration Plan Finalized (Tasks 1-9)
228 " 🔵 Local Skill Reference Files Available for Tauri v2, Tailwind v4, shadcn
229 " 🔵 Tailwind v4 + shadcn Critical Gotchas and Template Files Loaded
230 10:12p 🟣 Desktop App Directory Structure Created
231 " 🟣 Desktop Scaffold Config Files Written: package.json, vite.config.ts, tsconfig.json
232 " 🟣 Desktop Scaffold Config Files Completed: TypeScript, HTML, shadcn, gitignore
233 " 🟣 Custom Design System: Cyberpunk Dark-Only Theme with Full Token Architecture
234 10:13p 🟣 App Entry Point and Core Providers Wired: main.tsx, ThemeProvider, cn utility
235 " 🟣 App Shell with Live Sidecar Connection Status and 3-Column Grid Layout
236 " 🟣 Rust Crate Manifest Written: Cargo.toml with Tauri 2 and Tokio
237 10:14p 🟣 Tauri Backend Boilerplate: build.rs, tauri.conf.json, main.rs
238 " 🟣 Rust lib.rs: AppState, get_sidecar_port Command, Sidecar Lifecycle Management
239 " 🟣 sidecar.rs: Python Process Spawn, Port Discovery, Lightweight TCP Health Probe
240 10:17p ⚖️ office.py Migration to Tauri Desktop App
241 10:18p 🟣 Custom Tauri App Icon Generated via Python
242 " 🔵 Tauri Icon Generation Failed: node_modules Missing
243 " 🔵 pnpm Install Output Suppressed by rtk Filter
244 " 🔴 pnpm Install Failing: @hookform/resolvers Version Doesn't Exist
245 10:19p 🔴 Multiple Non-Existent npm Versions in desktop/package.json
246 " ✅ desktop/package.json Stripped to Scripts-Only for Fresh Install
247 " 🟣 All Runtime Dependencies Installed Successfully
248 " 🟣 Dev Dependencies Installed — Major Version Upgrades vs Original Specs
249 " 🟣 Tauri Icon Set Generated for All Platforms
250 " 🔵 Existing Brand Assets Found in /assets Directory
251 10:20p 🟣 Desktop App Brand Assets Established in public/
252 " 🔵 TypeScript 6 Deprecates baseUrl in tsconfig
253 " 🔴 TypeScript 6 baseUrl Deprecation Fixed in tsconfig.app.json
254 " 🟣 Vite Production Build Passes — Desktop Frontend Compiles
255 10:22p 🔵 Rust Backend Has Two Compile Errors in sidecar.rs and lib.rs
256 " 🔴 Both Rust Compile Errors Fixed in Cargo.toml and lib.rs
257 " 🔵 E0597 Lifetime Error Persists After app_handle Clone — Semicolon Fix Still Needed
258 " 🔴 Rust Borrow Lifetime Fixed — cargo check Passes Clean
259 10:23p 🔵 Desktop App File Structure Complete — Task 1 Marked Done
S24 Migrate office.py Python tool to Tauri cross-platform desktop app with React 19, shadcn, Tailwind v4, Zustand, TanStack Query, RxJS — Phase 0 scaffold complete (May 8 at 10:23 PM)
260 10:26p ⚖️ Task Management Folder Structure with Todo/In-Progress/Done Files
261 " ✅ Tasks Kanban Folder Structure Created
262 " ✅ Tasks Board README Created for office.py → Tauri Migration
263 10:27p 🟣 Phase 0 Complete: Tauri 2 + React 19 + TS Desktop Scaffold
264 " ✅ Phase 1 Started: Python Sidecar Plumbing
265 " ✅ Phase 2 Planned: Type-Safe Data Layer with TanStack Query + RxJS SSE
266 " ✅ Phase 3 Planned: Production Layout Shell with Resizable Panels
267 10:28p ✅ Phase 4 Planned: Live Dashboard Surfaces with System Monitor + Event Log
268 " ✅ Phase 5 Planned: Three.js 3D Viewport Replacing CSS Desk Cluster
269 " ✅ Phase 6 Planned: Seven Modal Feature Modules Porting office.py UI
270 " ✅ Phase 7 Planned: Cross-Platform Bundling with Embedded Python Sidecar

Access 162k tokens of past work via get_observations([IDs]) or mem-search skill.
</claude-mem-context>
