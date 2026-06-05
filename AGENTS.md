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

# [agent-ctrl] recent context, 2026-05-19 8:36pm GMT+3

Legend: 🎯session 🔴bugfix 🟣feature 🔄refactor ✅change 🔵discovery ⚖️decision 🚨security_alert 🔐security_note
Format: ID TIME TYPE TITLE
Fetch details: get_observations([IDs]) | Search: mem-search skill

Stats: 50 obs (19,541t read) | 1,387,186t work | 99% savings

### May 8, 2026
S25 Biome init + Footer.tsx CSS class alignment with office.py HTML structure in agent-ctrl/desktop (May 8 at 10:23 PM)
### May 9, 2026
S26 Biome init + Footer.tsx/index.css aligned to office.py visual style in agent-ctrl/desktop (May 9 at 4:48 PM)
S27 Engine logic extraction from Python to prompt-driven management — remove business logic from engine/ Python files, convert office.py legacy UI to desktop/, enable full management via desktop/ and stored prompts (May 9 at 4:51 PM)
S28 Engine logic extraction complete — CLAUDE.md architecture documentation written to codify the prompt-driven design principles for all future development (May 9 at 6:40 PM)
S29 Complete engine logic extraction from Python to prompt-driven architecture — full changelog documented in Turkish for the team (May 9 at 6:41 PM)
S30 Code review of desktop app API client and Tauri IPC contract — identifying critical bugs before merge (May 9 at 6:43 PM)
### May 10, 2026
425 3:14p 🔵 cargo check Completed — Process Exited With No Output Collected
426 " 🔵 cargo check Error Is Environment-Only — Rust Code Compiles, Missing dist/ Directory
427 3:15p 🔴 PR #26 Merge Fully Staged — Zero Unmerged Files, 14 Changes Ready to Commit
428 " 🔴 Merge Commit 9b16924 Pushed to origin/issue-18 — PR #26 Conflict Resolution Complete
429 " 🔴 PR #26 Conflict Fully Resolved — GitHub Confirms MERGEABLE / CLEAN
### May 11, 2026
430 12:13a ⚖️ Desktop App Review: Critical Integration Checklist Identified
431 " 🔵 Desktop API Client: Dual-Path Routing via Tauri Runtime Detection
432 " 🔵 Rust api_request Command Uses snake_case Field Names vs TypeScript camelCase
433 " 🔵 Desktop package.json Has No engines Field — Node Version Constraint Unenforced
434 " 🔵 ConfigModal Integration Test Structure: jsdom + React Root, No Query Library
435 12:14a 🔵 Confirmed IPC Contract Bug: timeoutMs Silently Ignored on Native Tauri Path
S31 Desktop app Tauri IPC review — fix plan delivered in Turkish with two immediate code fixes and two follow-up actions (May 11 at 12:15 AM)
S32 Desktop app Tauri IPC review + GitHub token scope verification — all blockers now clarified, awaiting issue number and action to execute gh commands (May 11 at 12:15 AM)
437 12:16a 🟣 office.py API Surface Migrated to Rust/Tauri Command Layer
438 " 🟣 TypeScript Zod Schemas Added for `improve_prompt`, `test_notification`, `import_legacy`
439 " 🔴 Native `invoke` Path Restricted to Real Tauri Runtime to Fix Test Environment
440 " 🔵 GitHub Token and Node.js Version Blocked Entire PR/Issue Close Workflow
436 " 🔵 GitHub PAT Already Has repo Scope — Token Blocker Was a False Alarm
S33 Fix 4 failing tests in agent-ctrl/desktop: agents.queries, api.contract, and config-modal integration tests (May 11 at 12:16 AM)
441 12:17a 🔵 Skill Files Located at `~/.agents/skills/`, Not `~/.codex/skills/`
442 " 🔵 `improve_prompt` and `test_notification` Call External APIs Directly from Rust, Not via Sidecar
443 " 🔵 Committed vs Uncommitted Changes on `issue-12`: Two Distinct Layers
444 " 🔵 `office_api.rs` Contains `pick_value` Config Cascade: Body → Secrets → Settings → Env → Fallback
445 12:18a 🔵 Node.js v18.20.4 Active Despite pnpm Binary from v23.3.0 Install — Root Cause of Vitest Failure
446 " 🔵 `.agents/skills/` Directory Is Git-Tracked in the Repository
447 " 🔵 `desktop/package.json` lint Script Is `tsc --noEmit`, Not Biome or ESLint
448 " 🔵 TypeScript Type-Check Passes Clean When Run with `cd desktop && pnpm exec tsc -b`
449 " 🟣 Comprehensive Zod Schema Layer in `desktop/src/types/api.ts` Covers Full API Surface
450 12:19a 🔵 GitHub MCP Tool Returns 404 on `agent-control` Repo for Both PR Creation and Issue Update
451 " 🔵 Vitest Worker Processes Spawn Under Node v23.3.0 While CLI Wrapper Reports v18.20.4
452 12:21a 🟣 office.py API Surface Migrated to Rust/Tauri Command Layer (Issue #12)
453 " 🔴 apiRequest() Made Test-Environment Safe via Tauri Runtime Detection
454 " 🔵 Two Persistent Blockers Prevent Full CI/CD Closure on Issue #12
455 12:24a 🔴 IPC Field Name Mismatch Fixed: timeoutMs → timeout_ms in api_request Invoke Call
456 " 🔴 resolveBaseUrl() Now Safe Without Tauri Runtime (No Unconditional invoke)
457 " 🔵 Vitest/Rolldown Startup Crash Confirmed: node:util.styleText Missing in Node 18.20.4
458 " 🔵 GitHub PAT Blocks All Write Mutations: PR Create, Comment, Label, and Close
459 12:26a 🔵 agent-ctrl/desktop Test Suite: 4 Failing Tests Across 3 Files
460 12:28a 🔵 Codex CLI Failed to Complete PR/Commit/Issue Tasks for Issue #12
461 " 🔵 setup.ts Edit Not Persisted: IS_REACT_ACT_ENVIRONMENT Flag Missing from File
462 " 🔴 Added IS_REACT_ACT_ENVIRONMENT Flag to Vitest Setup for React 19
463 " 🔴 Refactored config-modal.test.tsx to Use vi.hoisted() for Stable Mock References
464 12:29a 🟣 Tauri Runtime Detection Guard Added to `apiRequest` in Desktop API Client
465 " 🔴 Missing `secrets.queries` Mock Fixed in `config-modal` Integration Test
466 " 🔵 PR #22 for `issue-12` Already Merged — Session Believed No PR Existed
467 " 🔵 GitHub Token Lacks `addComment`/`repo` Scope — Blocks Issue Automation
S34 Fix 4 failing tests in agent-ctrl/desktop — config-modal integration test fully reworked for React 19 + Vitest compatibility (May 11 at 12:29 AM)
469 12:32a 🔵 PR #28 Conflict Analysis: Three Files with Incompatible Divergences
470 " 🔴 Merge Conflict Resolution for PR #28 in Git Worktree
471 " 🔵 Duplicate import_legacy Tauri Command: office_api vs control_plane
468 " 🔵 Issue #15 Dashboard UI Parity Blocked by Repeated OpenAI Codex Usage Limit Failures
472 12:33a 🔴 PR #28 Conflict Fully Resolved: Rust Compiled, TypeScript Checked, All Tests Pass
473 12:36a 🔵 Issue #17 Blocked by OpenAI Codex API Rate Limits (5+ Failed Attempts)
474 " ⚖️ Architecture Decision: Replace Python SSE Backend with Rust/Tauri v2 Native Events

Access 1387k tokens of past work via get_observations([IDs]) or mem-search skill.
</claude-mem-context>
