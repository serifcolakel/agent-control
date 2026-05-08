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


<claude-mem-context>
# Memory Context

# [agent-ctrl] recent context, 2026-05-04 3:26pm GMT+3

Legend: 🎯session 🔴bugfix 🟣feature 🔄refactor ✅change 🔵discovery ⚖️decision 🚨security_alert 🔐security_note
Format: ID TIME TYPE TITLE
Fetch details: get_observations([IDs]) | Search: mem-search skill

Stats: 50 obs (19,635t read) | 433,487t work | 95% savings

### May 2, 2026
S8 agent-ctrl desktop FE overhaul: shadcn/Tailwind v4 adoption, full office.py design system port, agent project-scoping + background prompt-run capability (May 2 at 3:34 PM)
S5 agent-ctrl desktop FE overhaul: shadcn/Tailwind v4 adoption, office.py design system, agent working-dir + prompt-run capability (May 2 at 3:34 PM)
S6 agent-ctrl desktop FE overhaul: shadcn/Tailwind v4, office.py design system deep-read, agent working-dir + prompt-run, TypeScript and Vite fixes (May 2 at 3:34 PM)
S9 agent-ctrl dashboard: real-time log fix, agent modal task visibility, runtime inspector modal, ProviderResult.run_meta extraction (May 2 at 3:35 PM)
### May 4, 2026
S10 Fix RESET button (non-functional) + header button improvements with icons and meaningful names (May 4 at 12:01 AM)
S11 Editable system instruction for OpenRouter AI prompt improvement + full Prompt Editor UX overhaul (May 4 at 12:22 AM)
44 12:23a 🔵 Header Button Patch Re-Applied Due to Stale RTK Cache Read
45 " 🟣 SVG Icons Added to All Control Plane Modal Buttons
46 12:39a 🟣 OpenRouter-Powered Prompt Editor AI Suggestions + Clickable CONTACT Link
47 " 🟣 POST /api/prompt/improve Endpoint — OpenRouter AI Prompt Enhancement
48 " 🟣 Prompt Editor UI Rebuilt: Suggestion CRUD + AI Improve Button + Clickable CONTACT Link
49 " 🟣 Prompt Suggestion CRUD + AI Improve JS Implementation Complete
50 12:40a 🔴 Prompt Suggestion Preview Changed from div to textarea; .textContent → .value
51 12:42a 🔵 LINEAR_TEAM_NAME 'Fonyx' and Linear Link Still Unrenamed in office.py
52 " 🔵 Duplicate CSS Blocks Confirmed in office.py — Two kv-list/kv-row Rule Sets
53 12:43a 🔄 KV Row System Rebuilt: select+custom-input → plain text input with locked/editable distinction
54 12:45a 🔴 improvePromptWithAI() Gets Loading State Guard and try/finally Cleanup
55 12:51a 🟣 Prompt Editor UX Overhaul Requested: Radio Card File Selection + Icon Buttons + Suggestions Reorganization
56 " 🟣 Prompt File List Active State CSS + Help Text Style Added
57 " 🟣 Prompt Editor Modal Fully Iconified + Turkish Helper Text Added to All Sections
58 12:52a 🟣 Prompt File List Radio-Card Selection Implemented via selectedPromptLibraryIdx State
59 12:59a 🟣 User Requests Editable System Prompt Input for OpenRouter AI Improvement
60 " 🟣 Editable "Improve Instruction" Textarea Added to Prompt Editor Suggestions Panel
61 " 🟣 Editable Improve Instruction Wired End-to-End: localStorage Persistence + Backend Override
S12 Configuration modal extracted from Agent Control + complete button iconification across all modals (May 4 at 1:02 AM)
62 1:03a 🔵 info.opencode_active JS Bug Confirmed Live in office.py pollSysInfo()
63 " 🟣 Remaining Iconless Buttons in Agent Control Plane + Folder Picker Modals Get SVG Icons
64 " 🟣 Dossier Panel Action Buttons Iconified + "Close Dossier" Renamed
65 1:06a 🟣 Configuration Extracted to Dedicated Modal + CONFIGURE Button Added to Header
66 1:07a 🟣 openConfigModal/closeConfigModal JS + loadRuntimeInspector inline Mode Added
S13 Info-tip tooltip badges: circular style with hover glow, "?" symbol, Turkish tooltips on all major labels (May 4 at 1:07 AM)
67 " ✅ Runtime Inspector CSS Compacted for Inline Configuration Modal Display
68 1:08a 🟣 Tooltip Info Tip CSS Classes Added for Field Labels
69 " 🔵 RTK Cache Stale: .folder-item-meta font-size Mismatch Caused apply_patch Failure
70 " 🟣 Turkish Tooltip Info-Tips Added to Header Buttons and Modal Section Labels
71 1:09a ✅ Info-Tip Badge Styled as Circular with Hover Glow Effect
72 1:10a ✅ Info-Tip Badge Text Changed from "i" to "?" via Perl In-Place Regex
S14 New SVG brand mark asset for navbar logo replacing logo.ico (May 4 at 1:12 AM)
73 1:12a 🟣 Agent Control SVG Brand Mark Created and Swapped in for logo.ico in Navbar
74 2:42p 🔵 Linear MCP Tool Response Exceeds Token Limit for Assigned Issues
75 " 🔵 Linear MCP Response JSON Structure Mismatch — Issues Nested in `text` Field
76 2:43p 🔵 Linear MCP File Confirmed: Single Wrapper Object, Issues in `parsed[0].text`
77 " 🔵 Linear MCP Response Structure: `{issues, hasNextPage, cursor}` — 50 Assigned Tasks Retrieved
S15 List assigned Linear tasks for user serifcolakel0@gmail.com — retrieved and parsed 50 FON project tasks (May 4 at 2:43 PM)
78 " 🟣 Linear MCP Integration Connected to Claude and Gemini CLI Providers
79 " 🔵 agent-ctrl Project Architecture: Multi-Provider Engine with Linear Tracker
80 " 🔵 RTK (Rust Token Killer) — Token-Optimized Shell Command Proxy
81 2:44p 🔵 Gemini Has No Dedicated Provider Adapter — Runs Through CliProviderAdapter
82 " 🔵 ClaudeProviderAdapter Uses Structured JSON Schema Enforcement via --json-schema Flag
83 " 🔵 agent-ctrl Control Plane Uses SQLite DB-First with registry.json Fallback
84 " 🔵 Orchestrator Task Lifecycle: fetch → move-in-progress → provider.run() → finalize with Cooldowns
85 2:45p 🔵 Live Agent Registry: Only Two Agents Configured — Both Use CLI Provider with codex/opencode
86 " 🟣 Added --validate-provider CLI Flag with validate_provider_once() to runner.py
87 " 🔵 Gemini CLI Validation: Passed but Reports "MCP Issues Detected" and Wrong Workspace
88 " 🔵 Claude CLI Validation: Passed via CliProviderAdapter but Returned Markdown-Fenced JSON
89 " 🔴 Fixed ClaudeProviderAdapter Failing with Empty Model — Now Falls Back to "haiku"
117 3:21p 🔵 Gemini CLI Provider Fails with Node.js ESM Regex SyntaxError on FON-158
118 " 🔵 rust-dev Agent DB Config and Gemini CLI Installation Path Confirmed
119 3:22p 🟣 CLI Provider Now Pins Binary to Absolute Path via _pin_cli_binary()
120 " 🔵 _pin_cli_binary Fix Confirmed: Gemini Now Invoked with Absolute Path

Access 433k tokens of past work via get_observations([IDs]) or mem-search skill.
</claude-mem-context>