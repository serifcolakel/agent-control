# AGENTS.md — Agent Governance as Code

> **Ref:** @/Users/serifcolakel/.codex/RTK.md
>
> This file is the **primary governance contract** for all AI agents operating in this repository.
> It is versioned, diffable, and must be read in full before any code change is made.
> Agents must treat this file as a living specification — not a one-time prompt.

---

## 1. Project Identity

**Agent Control** is a local operations console and runtime for configurable AI agents. The Python-first implementation consists of:

| File / Dir | Responsibility |
|---|---|
| `office.py` | Browser UI + HTTP API + control plane surface (3 761 lines — needs decomposition) |
| `runner.py` | Agent runtime entrypoint and loop |
| `engine/` | Shared runtime: config, orchestration, providers, trackers, memory, notifications, launchd |
| `desktop/` | Tauri desktop app — **IGNORE in this governance scope** |

Long-term direction (`ROADMAP.md`): migrate `office.py` feature set to a Tauri desktop app with Rust/Go core.

---

## 2. Start Condition (Hard Gate)

Before modifying any code, ALL of the following must be satisfied:

- [ ] You have read this entire file
- [ ] The change target is in the **allowed scope** (§6 Scope Boundaries)
- [ ] No active freeze period (release, incident, etc.)
- [ ] You have inspected the relevant source file before editing it

If any condition is unmet:

- Do NOT modify code
- Do NOT commit
- Do NOT open a PR
- State the blocker clearly and stop

---

## 3. Improvement Loop Protocol

Agents must operate in a **deterministic improvement loop** against the catalog in §4.
The loop never ends — when the catalog is complete, the agent may expand it.

```
┌────────────────────────────────────────────────────────────────────┐
│                     AGENT IMPROVEMENT LOOP                         │
├────────────────────────────────────────────────────────────────────┤
│                                                                    │
│  1. SCAN   → Read §4 catalog. Find highest-priority open item.    │
│  2. ASSESS → Inspect the target file(s) thoroughly first.         │
│  3. PLAN   → Design change. Keep blast radius minimal.            │
│  4. IMPL   → Make the change. Touch only allowed scope.           │
│  5. VERIFY → Run all validation gates from §8.                    │
│  6. REPORT → Document what changed (§9 Output Format).            │
│  7. LOOP   → Return to step 1. Pick the next open item.           │
│                                                                    │
│  EXIT: Catalog is empty, or a BLOCKER prevents progress.          │
│  On BLOCKER: document it clearly, stop this item, move to next.   │
└────────────────────────────────────────────────────────────────────┘
```

### Loop Rules

- Process **one catalog item at a time**. Do not batch multiple items in one commit.
- After completing an item, mark it `[x]` in the catalog below and commit.
- If a task reveals a new improvement opportunity, append it to §4 before continuing.
- Never silently skip an item — either complete it or mark it `[BLOCKED: reason]`.

---

## 4. Improvement Catalog

> Status key: `[ ]` open · `[/]` in progress · `[x]` done · `[BLOCKED: reason]` blocked

### P0 — office.py Decomposition (Critical)

`office.py` is 3 761 lines. It must be decomposed without breaking the running server.
Each extraction must leave `office.py` importing from the new module — not duplicating logic.

- [x] **P0-A** Extract HTML template string to `templates/office.html`
  - Target: `TEMPLATE = r"""..."""` block (~2 800 lines, line ~841 onward)
  - New file: `templates/office.html`
  - office.py change: `TEMPLATE = Path("templates/office.html").read_text(encoding="utf-8")`
  - Verify: server still serves `/` correctly after extraction

- [x] **P0-B** Extract `OfficeEngine` class to `engine/office_engine.py`
  - Target: `class OfficeEngine` with `parse_db_state` and `parse_log` (~190 lines)
  - New file: `engine/office_engine.py`
  - office.py change: `from engine.office_engine import OfficeEngine`
  - Verify: `python3 -m compileall office.py engine/office_engine.py`

- [x] **P0-C** Extract `AgentManager` class to `engine/agent_manager.py`
  - Target: `class AgentManager` (~240 lines)
  - New file: `engine/agent_manager.py`
  - office.py change: `from engine.agent_manager import AgentManager`
  - Verify: agent actions (start/stop/restart) still work via API

- [x] **P0-D** Extract system info functions to `engine/sysinfo.py`
  - Target: `get_managed_services()` and `get_system_info()` (~65 lines)
  - New file: `engine/sysinfo.py`
  - office.py change: `from engine.sysinfo import get_system_info, get_managed_services`
  - Verify: `/api/sysinfo` still returns correct data

- [x] **P0-E** Extract HTTP route handlers to `engine/routes.py`
  - Target: `do_GET`, `do_POST`, `do_PUT`, `do_DELETE` logic blocks (move business logic; keep HTTP dispatch in `OfficeHandler`)
  - New file: `engine/routes.py` with named handler functions
  - office.py change: `OfficeHandler` delegates to route functions
  - Verify: all API endpoints respond correctly

### P1 — Type Hints and Code Quality

- [x] **P1-A** Add full type hints to all public functions in `engine/control_plane.py`
  - Use `from __future__ import annotations` at top
  - Add return types and parameter types to all public methods
  - Verify: `python3 -m compileall engine/control_plane.py`

- [x] **P1-B** Add full type hints to all public functions in `engine/config.py`
  - Verify: `python3 -m compileall engine/config.py`

- [x] **P1-C** Add `/api/health` endpoint to office.py
  - Returns: `{"ok": true, "agents": <count>, "uptime_seconds": <float>}`
  - Location: `do_GET` in `OfficeHandler`
  - Verify: `curl http://localhost:8080/api/health`

- [x] **P1-D** Deduplicate `run_agent` and `run_agent_once` in `runner.py`
  - Both functions share ~80% identical setup code — extract `_setup_agent_env(cfg)` helper
  - Verify: `python3 -m compileall runner.py`

### P2 — Documentation and Robustness

- [x] **P2-A** Add docstrings to all public classes and methods in `engine/orchestrator.py`
  - Follow Google-style docstring format
  - Verify: `python3 -m compileall engine/orchestrator.py`

- [x] **P2-B** Improve error handling in `engine/provider_cli.py`
  - Ensure timeout kills child process tree (not just parent)
  - Add structured logging for CLI command start, exit code, stdout summary
  - Verify: `python3 -m compileall engine/provider_cli.py`

- [x] **P2-C** Add structured logging option to `runner.py`
  - Add `--log-format json` argument that switches to JSON log output
  - Verify: `python3 runner.py --help` shows the new flag

- [x] **P2-D** Harden `engine/tracker_local.py` for missing/empty task files
  - Add graceful handling when `.md` task file has no frontmatter
  - Add graceful handling when task directory doesn't exist yet
  - Verify: `python3 -m compileall engine/tracker_local.py`

### P3 — Validation and Testing

- [x] **P3-A** Validate local task source end-to-end
  - Created `data/agents/test-agent/tasks/todo/TEST-001.md` with frontmatter
  - Ran `python3 runner.py --agent test-agent --once --registry /tmp/test-registry.json`
  - **Result**: Task picked up from `todo/`, processed by noop provider (status=blocked), moved to `done/`. DB created with all events (cycle_start, task_start, task_failed) and run record. Full flow works.

- [x] **P3-B** Validate GitHub task source end-to-end
  - Configured agent with `task_source.type = "github"`, used GITHUB_TOKEN + serifcolakel/tefas-scraper
  - Ran `python3 runner.py --agent test-agent-gh --once --registry /tmp/test-registry-github.json`
  - **Result**: GitHub API connected, open issues fetched, PRs correctly filtered out (`"pull_request" in node` check). Repo only had open PRs (no open issues), so zero tasks returned and prompt-only cycle ran. Flow is functional.

- [x] **P3-C** Add unit tests for `OfficeEngine` (after P0-B extracts it)
  - File: `tests/test_office_engine.py`
  - Cover: `parse_db_state` with mock SQLite, `parse_log` with sample log strings
  - Verify: `python3 -m pytest tests/test_office_engine.py -v`

- [x] **P3-D** Add unit tests for `AgentManager` (after P0-C extracts it)
  - File: `tests/test_agent_manager.py`
  - Cover: `get_all_states`, `perform_action` with mocked plist/launchd
  - Verify: `python3 -m pytest tests/test_agent_manager.py -v`

### P4 — Code Quality and Security

- [x] **P4-A** Remove duplicate `_prompt_path` method in `ControlPlane`
  - Target: `engine/control_plane.py:388-390` — second definition shadows line 165-166
  - Fix: Remove duplicate; all callers already resolve to the same logic
  - Verify: `python3 -m compileall engine/control_plane.py`

- [x] **P4-B** Fix `git add -A` policy violation in `engine/git_utils.py`
  - Target: `git_utils.py:38` — `git add -A` is explicitly forbidden by AGENTS.md §6
  - Fix: Change to `git add --update` to stage only tracked files
  - Verify: `python3 -m compileall engine/git_utils.py`

- [x] **P4-C** Add type annotations to `AgentManager.__init__` and `reload_config`
  - Target: `engine/agent_manager.py:17-25`
  - Fix: Add `config_path: Path, project_root: Path` and `-> None` return types
  - Verify: `python3 -m compileall engine/agent_manager.py`

- [x] **P4-D** Fix `NoopProviderAdapter.run()` parameter name mismatch
  - Target: `engine/provider_noop.py:8` — third param is `agent_persona` but base class uses `prompt`
  - Fix: Rename to `prompt` to match `ProviderAdapter` base class contract
  - Verify: `python3 -m compileall engine/provider_noop.py`

- [x] **P4-E** Fix `import_legacy.py` wrong `project_root` resolution
  - Target: `import_legacy.py:19` — `.parent.parent` goes one level too far for a root-level script
  - Fix: Change to `.parent`
  - Verify: `python3 -m compileall import_legacy.py`

- [x] **P4-F** Remove `shell=True` from `get_managed_services` and add return types
  - Target: `engine/sysinfo.py:5-25` — `shell=True` with f-string interpolation is a security concern
  - Fix: Use `subprocess.run(["launchctl", "list"])` and filter in Python; add return type `-> list[dict[str, Any]]`
  - Verify: `python3 -m compileall engine/sysinfo.py`

- [BLOCKED: file never created, no code references it] **P4-G** Fix SQL injection risk in `tracker_linear.py` label fetch query
  - Target: `engine/tracker_linear.py:223` — uses `%s` formatting for GraphQL query with `issue_id`
  - Fix: Use GraphQL `variables` dict parameter instead
  - Note: File `engine/tracker_linear.py` was never created. P4-G requires creating the Linear tracker adapter first.

- [x] **P4-H** ~~Remove unused imports from `engine/notifications.py`~~ [BLOCKED: scan was incorrect — both `Path` and `sqlite3` are still in use]

- [x] **P4-I** Add type annotations to all route handler functions in `engine/routes.py`
  - Target: `engine/routes.py` — every handler function is missing parameter/return types
  - Fix: Add `from __future__ import annotations` and type all handler signatures
  - Verify: `python3 -m compileall engine/routes.py`

### P5 — Tauri Parity and Migration Preparation

- [x] **P5-A** Create tauri feature parity inventory checklist (Tauri Phase 3 target)
  - Create a detailed features mapping, API mappings, and SSE-to-Tauri-event design specs.
  - New file: `tauri_feature_inventory.md` in brain artifacts.
  - Verify: File matches all features from templates/office.html and engine/routes.py.

### P6 — Performance Optimizations

- [x] **P6-A** Implement time-based caching for subprocess calls in `engine/sysinfo.py`
  - Target: cache launchctl and ps aux calls to lower CPU overhead.
  - Verify: compile checks and immediate UI updates on start/stop actions.
- [x] **P6-B** Implement state-diff rendering and live log updates in `templates/office.html`
  - Target: only rebuild desks/cards if agent states change. Refactor openDossier to update logs in real-time.
  - Verify: dossier updates dynamically when agent runs.

### P7 — Rate-Limit Detection & Log-Wrapping Fixes

- [x] **P7-A** Implement rate-limit/quota/auth check logic for CLI adapters and run pre-flight check at runner startup.
- [x] **P7-B** Fix log truncation, implement pre-wrap styles, and add gold styling for Blocked state cards/modal warnings.
- [x] **P7-C** Add documentation links next to CLI Command fields and support Copilot CLI tool.

### P8 — Stability & Code Quality Fixes

- [x] **P8-A** Add missing `ControlPlane.find_agent()` public method (critical)
  - Target: `engine/control_plane.py` — `handle_post_create_agent` called `find_agent()` which didn't exist
  - Fix: Added `find_agent()` that delegates to `_find()`
  - Verify: `python3 -c "from engine.control_plane import ControlPlane; assert hasattr(ControlPlane, 'find_agent')"`

- [x] **P8-B** Rename `cli_active` to `opencode_active` in sysinfo.py to match frontend contract
  - Target: `engine/sysinfo.py` — backend returned `cli_active` but frontend expected `opencode_active`
  - Fix: Renamed key in response dict and update logic
  - Verify: `templates/office.html` references `info.opencode_active`

- [x] **P8-C** Fix `tracker_local.py` task movement ignoring result status
  - Target: `engine/tracker_local.py:98-113` — `move_after_result` always moved tasks to `"done"`
  - Fix: Check `result.status` — move to `"done"` on success, `"blocked"` on blocked, fallback to `next_state`
  - Verify: `python3 -m compileall engine/tracker_local.py`

- [x] **P8-D** Fix Telegram notification retry consuming unread response body
  - Target: `engine/notifications.py:56-60` — retry without consuming first response body
  - Fix: Added `response.read()` before reusing connection for retry
  - Verify: `python3 -m compileall engine/notifications.py`

- [x] **P8-E** Harden `handle_delete_git_project` path sanitization
  - Target: `engine/routes.py:774-777` — `shutil.rmtree` on user-supplied path without guard
  - Fix: Added `.resolve()` and prefix check against `project_root`
  - Verify: `python3 -m pytest tests/test_git_integration.py -v`

- [x] **P8-F** Remove unused `LINEAR_API_KEY` from `office.py`
  - Target: `office.py:20` — env var read but never used
  - Fix: Removed the dead code
  - Verify: `python3 -m compileall office.py`

- [x] **P8-G** Remove unused `TrackerAdapter` import from `runner.py`
  - Target: `runner.py:38` — import not used anywhere in the file
  - Fix: Removed unused import
  - Verify: `python3 -m compileall runner.py`

- [x] **P8-H** Add `HttpOnly` flag to `github_user` cookie
  - Target: `engine/routes.py:970` — cookie missing HttpOnly/Secure flags (XSS risk)
  - Fix: Added `HttpOnly` to Set-Cookie header
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P8-I** Fix cron `*/0` zero-step crash in `plist.py`
  - Target: `engine/plist.py:31-33` — `range(offset, max_val, 0)` raises ValueError
  - Fix: Added `if step == 0: return None`
  - Verify: `python3 -m compileall engine/plist.py`

- [x] **P8-J** Fix Turkish error string in `orchestrator.py`
  - Target: `engine/orchestrator.py:157` — `"Hatası"` → `"Error"`
  - Fix: Changed to English
  - Verify: `python3 -m compileall engine/orchestrator.py`

- [x] **P8-K** Remove redundant local imports in `routes.py`
  - Target: `engine/routes.py` — duplicate `Path`, `parse_qs`, `urlencode` imports inside function bodies
  - Fix: Moved `urlencode` to module level, removed redundant local imports
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P8-L** Fix double child process termination in `provider_cli.py`
  - Target: `engine/provider_cli.py:124-134` — `_terminate_process_group` called twice on timeout
  - Fix: Added `_timeout_happened` flag to skip redundant termination in `finally`
  - Verify: `python3 -m compileall engine/provider_cli.py`

- [x] **P8-M** Use `.get()` for safe dict access in `agent_manager.py`
  - Target: `engine/agent_manager.py:157` — direct `a["id"]` instead of `a.get("id")`
  - Fix: Changed to `.get("id")`
  - Verify: `python3 -m compileall engine/agent_manager.py`

### P9 — Bug Fixes & Production Readiness

- [x] **P9-A** Fix `tracker_local.py` status check — `result.status == "success"` never matched providers returning `"completed"`
  - Target: `engine/tracker_local.py:103`
  - Fix: Changed to `result.status in {"success", "completed"}`
  - Verify: `python3 -m compileall engine/tracker_local.py`

- [x] **P9-B** Fix `legacy_import.py` default task source — defaulted to `"linear"` which crashes on `upsert_agent()` validation
  - Target: `engine/legacy_import.py:50-51`
  - Fix: Default to `"local"`, validate against `{"local", "none"}`
  - Verify: `python3 -m compileall engine/legacy_import.py`

- [x] **P9-C** Fix `office_engine.py` CLI regex — expected `:` after identifier but real logs have `(timeout=...` between
  - Target: `engine/office_engine.py:129`
  - Fix: Removed trailing `:` from regex; actual log format is `CLI provider command started for IDENT (timeout=...`
  - Verify: `python3 -m compileall engine/office_engine.py`

- [x] **P9-D** Remove stale `"openai"` from `runner.py --provider` choices — module was deleted
  - Target: `runner.py:514`
  - Fix: Changed `choices=["cli", "claude", "openai", "noop"]` → `["cli", "claude", "noop"]`
  - Verify: `python3 runner.py --help | grep provider`

- [x] **P9-E** Remove stale `cli_binary_path` when switching provider away from `cli`
  - Target: `engine/control_plane.py:298`
  - Fix: Added `agent.pop("cli_binary_path", None)` in `elif provider in {"claude", "noop"}`
  - Verify: `python3 -m compileall engine/control_plane.py`

- [x] **P9-F** Pass `project_root` to `get_system_info()` from the API handler
  - Target: `engine/routes.py:61-62`
  - Fix: Extract `project_root` from handler server and pass to `get_system_info_func`
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P9-G** Fix inconsistent dict access in `agent_manager.py` — `a["id"]` without guard
  - Target: `engine/agent_manager.py:76-84`
  - Fix: Extract `agent_id = a.get("id", "unknown")` and use consistently
  - Verify: `python3 -m compileall engine/agent_manager.py`

- [x] **P9-H** Translate Turkish notification strings to English in `agent_manager.py`
  - Target: `engine/agent_manager.py:177,189,205,211,221,235,255`
  - Fix: `durduruldu→stopped`, `başlatıldı→started`, `yeniden başlatıldı→restarted`, `servisi kuruldu→service installed`, `servisi kaldırıldı→service removed`, `tek döngü başlatıldı→single cycle started`, `runtime dosyaları temizlendi→runtime files cleaned`
  - Verify: `python3 -m compileall engine/agent_manager.py`

- [x] **P9-I** Add missing `"copilot"` to `runner.py --cli-tool` choices
  - Target: `runner.py:515`
  - Fix: Added `"copilot"` to argparse choices
  - Verify: `python3 runner.py --help | grep cli-tool`

- [x] **P9-J** Initialize `_timeout_happened` in `provider_cli.py __init__` instead of only in exception handler
  - Target: `engine/provider_cli.py:47`
  - Fix: Added `self._timeout_happened = False` in `__init__`, simplified `finally` block
  - Verify: `python3 -m compileall engine/provider_cli.py`

### P10 — Bug Fixes Round 3 (Stability & Correctness)

- [x] **P10-A** Remove `HttpOnly` flag from `github_user` cookie — breaks frontend GitHub integration
  - Target: `engine/routes.py:969`
  - Fix: Remove `HttpOnly` so frontend JS can read the cookie via `document.cookie`
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P10-B** Translate remaining Turkish string in `runner.py` — `Döngü Hatası` → `Loop Error`
  - Target: `runner.py:308`
  - Fix: Changed Turkish error string to English
  - Verify: `python3 -m compileall runner.py`

- [x] **P10-C** Fix thread-unsafe `os.environ` modification in `handle_post_test_notification`
  - Target: `engine/routes.py:441-466`
  - Fix: Use `finally` block to ensure env vars are restored even on failure
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P10-D** Wrap Telegram notifications in `orchestrator.py` with try/except
  - Target: `engine/orchestrator.py:140,178-179`
  - Fix: Prevent Telegram failures from being misattributed as task failures or blocking task processing count
  - Verify: `python3 -m compileall engine/orchestrator.py`

- [x] **P10-E** Fix direct dict access without `.get()` in `agent_manager.py`
  - Target: `engine/agent_manager.py:89,101,106`
  - Fix: Use `.get()` with default values to prevent KeyError on missing config keys
  - Verify: `python3 -m compileall engine/agent_manager.py`

- [x] **P10-F** Fix direct dict access without `.get()` in `config.py`
  - Target: `engine/config.py:185`
  - Fix: Use `.get("id", f"agent-{i}")` to prevent KeyError on corrupted data
  - Verify: `python3 -m compileall engine/config.py`

- [x] **P10-G** Remove unused `suppress` import from `office.py` and dead `test_notification` method
  - Target: `office.py:9`, `engine/control_plane.py:720-728`
  - Fix: Removed unused import and dead method using undocumented webhook env var
  - Verify: `python3 -m compileall office.py engine/control_plane.py`

- [x] **P10-H** Increase Telegram API timeout from 3s to 10s
  - Target: `engine/notifications.py:52`
  - Fix: 3 seconds was too short for external API — increased to 10s
  - Verify: `python3 -m compileall engine/notifications.py`

- [x] **P10-I** Fix outdated CLI help text in `runner.py`
  - Target: `runner.py:507`
  - Fix: `"from registry.json"` → `"from control plane DB or registry.json"`
  - Verify: `python3 runner.py --help | grep registry`

### P11 — Code Quality & Stability (Cleanup Round)

- [x] **P11-A** Remove unused `import subprocess` in `runner.py`
  - Target: `runner.py:21`
  - Fix: `import subprocess` was imported but never used in the file
  - Verify: `python3 -m compileall runner.py`

- [x] **P11-B** Remove unused `import os` in `office_engine.py`
  - Target: `engine/office_engine.py:1`
  - Fix: `import os` was imported but never used in the module
  - Verify: `python3 -m compileall engine/office_engine.py`

- [x] **P11-C** Fix bare `except Exception: pass` in `office.py` watcher
  - Target: `office.py:226-227`
  - Fix: Changed to `logging.warning("Watch error: %s", exc)` so errors are visible
  - Verify: `python3 -m compileall office.py`

- [x] **P11-D** Move `import shutil` to top level in `agent_manager.py`
  - Target: `engine/agent_manager.py:63-64`
  - Fix: `import shutil` was inside method body — moved to module-level imports
  - Verify: `python3 -m compileall engine/agent_manager.py`

- [x] **P11-E** Add `--gold` CSS variable to `:root` in `office.html`
  - Target: `templates/office.html:19-40`
  - Fix: `--gold: #f4a261` was missing from `:root`, but `var(--gold)` was used without fallback on line 5005
  - Verify: Visual check of blocked task bucket labels

- [x] **P11-F** Add SSE `onerror` handler with reconnection banner in `office.html`
  - Target: `templates/office.html:4236`
  - Fix: Missing `onerror` handler meant stale data during connection loss went undetected
  - Verify: Manual SSE disconnect test

- [x] **P11-G** Add `console.warn` to silent catch blocks in `office.html`
  - Target: `templates/office.html` — 5 silent `catch(e){}` blocks
  - Fix: Added `console.warn('...', e)` so errors are logged during development
  - Verify: `python3 -m compileall` (HTML is not compiled, visual verification)

### P12 — Bug Fixes Round 4 (Deep Stability)

- [x] **P12-A** Fix `config.py` NameError — `f"agent-{i}"` uses undefined `i`
  - Target: `engine/config.py:185` — `for a in data.get("agents", [])` without enumerate, `i` was undefined
  - Fix: Changed to `enumerate(data.get("agents", []))`, use `f"agent-{idx}"`, and extract `agent_id` variable for safe reuse
  - Verify: `python3 -m compileall engine/config.py`

- [x] **P12-B** Fix `config.py` eager `a["id"]` evaluation in default argument
  - Target: `engine/config.py:186` — `role=a.get("role", a["id"])` evaluates `a["id"]` eagerly before `.get()` runs
  - Fix: Changed to `role=a.get("role", agent_id)` using already-resolved `agent_id`
  - Verify: `python3 -m compileall engine/config.py`

- [x] **P12-C** Fix `agent_manager.py` rooms default — `[]` instead of `{}`
  - Target: `engine/agent_manager.py:89,101` — `a.get("rooms", [])` passes a list where dict is expected
  - Fix: Changed default to `{}` so `OfficeEngine` methods can call `.get()` on it
  - Verify: `python3 -m pytest tests/ -v`

- [x] **P12-D** Fix `routes.py` test provider using wrong `cli_command`/`cli_tool` keys
  - Target: `engine/routes.py:537-542` — read `cli_command`/`cli_tool` from top-level agent dict instead of `runtime.env`
  - Fix: Read from `agent["runtime"]["env"]["AGENT_CLI_COMMAND"]` and `AGENT_CLI_TOOL` first, fall back to direct keys
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P12-E** Fix `project_root` never set on ThreadedHTTPServer
  - Target: `office.py:233` — `getattr(handler.server, "project_root", None)` always returned `None`
  - Fix: Added `httpd.project_root = PROJECT_ROOT` after server creation
  - Verify: `python3 -m compileall office.py engine/routes.py`

- [x] **P12-F** Add thread-safe caching to `sysinfo.py`
  - Target: `engine/sysinfo.py` — module-level caches accessed without locks from multiple threads
  - Fix: Added `threading.Lock()` for both `_services_cache` and `_sysinfo_cache`, guard all reads/writes
  - Verify: `python3 -m compileall engine/sysinfo.py`

- [x] **P12-G** Fix `runner.py` busy-loop risk when `idle_sleep` is 0
  - Target: `runner.py:302` — `time.sleep(0)` yields CPU but creates tight loop
  - Fix: Changed to `max(idle_sleep, 1)` to ensure minimum 1-second sleep
  - Verify: `python3 -m compileall runner.py`

- [x] **P12-H** Fix `l` variable name readability in `agent_manager.py`
  - Target: `engine/agent_manager.py:103` — `[l.strip() for l in content.splitlines()]` uses `l` confused with `1`
  - Fix: Renamed to `line`
  - Verify: `python3 -m compileall engine/agent_manager.py`

### P13 — Code Quality, Type Safety & Logging Improvements

- [x] **P13-A** Add type annotations to `OfficeEngine.parse_db_state` and `parse_log`
  - Target: `engine/office_engine.py:9,99` — fully untyped public methods
  - Fix: Added `from __future__ import annotations`, parameter/return types
  - Verify: `python3 -m compileall engine/office_engine.py`

- [x] **P13-B** Add logging to bare except in `office_engine.py`
  - Target: `engine/office_engine.py:43,75` — silent exception swallowing
  - Fix: Added `logging.warning(...)` with context in both bare except blocks
  - Verify: `python3 -m compileall engine/office_engine.py`

- [x] **P13-C** Fix `l` variable name readability in `office_engine.py`
  - Target: `engine/office_engine.py:108` — `[l.strip() for l in lines[-40:]]`
  - Fix: Renamed `l` to `line`
  - Verify: `python3 -m compileall engine/office_engine.py`

- [x] **P13-D** Add logging to bare except in `agent_manager.py`
  - Target: `engine/agent_manager.py:98,131,142` — 3 silent except blocks
  - Fix: Added `logging.warning(...)` with agent_id context to each
  - Verify: `python3 -m compileall engine/agent_manager.py`

- [x] **P13-E** Fix `agent["command"]` KeyError risk in `agent_manager.py`
  - Target: `engine/agent_manager.py:189,202,204` — direct `agent["command"]` without `.get()`
  - Fix: Changed all 3 to `agent.get("command", [])`
  - Verify: `python3 -m compileall engine/agent_manager.py`

- [x] **P13-F** Add logging to bare except in `sysinfo.py`
  - Target: `engine/sysinfo.py:56` — silent exception swallowing in `get_managed_services`
  - Fix: Added `logging.warning(...)` with exception context
  - Verify: `python3 -m compileall engine/sysinfo.py`

- [x] **P13-G** Add logging to bare except in `provider_cli.py`
  - Target: `engine/provider_cli.py:268` — `_terminate_process_group` silent `except Exception: pass`
  - Fix: Added `logging.warning(...)` with pid context
  - Verify: `python3 -m compileall engine/provider_cli.py`

- [x] **P13-H** Raise `logging.debug` → `logging.warning` in `notifications.py`
  - Target: `engine/notifications.py:36` — Telegram secrets load failure logged at debug level
  - Fix: Changed to `logging.warning` so failures are visible in production logs
  - Verify: `python3 -m compileall engine/notifications.py`

- [x] **P13-I** Add logging to bare excepts in `routes.py`
  - Target: `engine/routes.py:56,631,679` — 3 silent `except Exception: pass` blocks
  - Fix: Added `logging.warning(...)` with context to each
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P13-J** Fix `result["resolved_path"]` without `.get()` across codebase
  - Target: `engine/control_plane.py:417`, `engine/routes.py:664,744` — KeyError risk if result dict is missing key
  - Fix: Changed all 3 to `result.get("resolved_path", "")`
  - Verify: `python3 -m compileall engine/control_plane.py engine/routes.py`

- [x] **P13-K** Add timeout to `git_utils._run` and `migrate_launchd._run`
  - Target: `engine/git_utils.py:11`, `migrate_launchd.py:22` — subprocess calls could hang indefinitely
  - Fix: Added `timeout=60` to git operations, `timeout=10` to launchctl
  - Verify: `python3 -m compileall engine/git_utils.py migrate_launchd.py`

- [x] **P13-L** Add type annotations to `runner.py` public functions
  - Target: `runner.py:49,64,94` — `signal_handler`, `build_provider`, `build_tracker` missing types
  - Fix: Added parameter/return types; added `TrackerAdapter` import
  - Verify: `python3 -m compileall runner.py`

- [x] **P13-M** Remove unused imports
  - Target: `migrate_launchd.py:5` (`json`), `office_registry.py:4` (`AgentConfig`)
  - Fix: Removed unused imports
  - Verify: `python3 -m compileall migrate_launchd.py engine/office_registry.py`

### P14 — Bug Fixes Round 5 (Deep Stability)

- [x] **P14-A** Fix missing `return info` in `sysinfo.py` `get_system_info()`
  - Target: `engine/sysinfo.py:103` — function fell through without returning on success path; `/api/sysinfo` returned `null`
  - Fix: Moved `return info` outside try/except so it executes on both success and error paths
  - Verify: `python3 -m compileall engine/sysinfo.py`

- [x] **P14-B** Fix cache write only in except block in `sysinfo.py`
  - Target: `engine/sysinfo.py:107-108` — `_sysinfo_cache` was only written in the `except` block, never on success
  - Fix: Deduplicated cache write to single location after try/except, runs on both paths
  - Verify: `python3 -m compileall engine/sysinfo.py`

- [x] **P14-C** Add missing lock acquisition in `invalidate_services_cache()`
  - Target: `engine/sysinfo.py:22-26` — modified cache globals without acquiring locks
  - Fix: Added `with _services_cache_lock` and `with _sysinfo_cache_lock` for thread safety
  - Verify: `python3 -m compileall engine/sysinfo.py`

- [x] **P14-D** Fix `_timeout_happened` never reset in `provider_cli.py` `run()`
  - Target: `engine/provider_cli.py:50` — after first timeout, flag stays `True` forever; subsequent calls skip process cleanup
  - Fix: Added `self._timeout_happened = False` at start of `run()` to reset on each invocation
  - Verify: `python3 -m compileall engine/provider_cli.py`

- [x] **P14-E** Fix env var restoration order in `handle_post_test_notification`
  - Target: `engine/routes.py:449-450` — `old_token`/`old_chat` saved AFTER `handler._read_json()` which can raise
  - Fix: Moved `os.environ.get()` calls before `try` block so originals are always captured
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P14-F** Move function-local imports to module level in `routes.py`
  - Target: `engine/routes.py:526-528` — `import subprocess`, `import shutil as _shutil`, `import tempfile as _tempfile` inside function body
  - Fix: Added module-level imports; updated function to use module-level names
  - Verify: `python3 -m compileall engine/routes.py`

### P15 — Stability & Crash Fixes (22 fixes)

- [x] **P15-A** Fix `_time` NameError in `routes.py` — `_time.perf_counter()` crashes test provider endpoint
  - Target: `engine/routes.py:615`
  - Fix: Changed to `time.perf_counter()`
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P15-B** Fix `working_dir` resolution in `routes.py` — read from top-level dict instead of `runtime.working_dir`
  - Target: `engine/routes.py:585`
  - Fix: Changed to `agent.get("runtime", {}).get("working_dir", ".")`
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P15-C** Fix unguarded `a.room.toUpperCase()` in `office.html` — crashes `renderCards()` if room is null
  - Target: `templates/office.html:4580`
  - Fix: Changed to `(a.room || '').toUpperCase()`
  - Verify: Visual check of card rendering

- [x] **P15-D** Fix unguarded `a.status.toUpperCase()` in `office.html` — crashes `renderCards()` if status is null
  - Target: `templates/office.html:4581`
  - Fix: Changed to `(a.status || '').toUpperCase()`

- [x] **P15-E** Fix unguarded `a.status.toUpperCase()` in `updateDossierData()` — crashes dossier modal
  - Target: `templates/office.html:4785`
  - Fix: Changed to `(a.status || '').toUpperCase()`

- [x] **P15-F** Fix unguarded `a.id.toLowerCase()` in `agentSVG()` — crashes analyst face rendering
  - Target: `templates/office.html:4385`
  - Fix: Changed to `(a.id || '').toLowerCase()`

- [x] **P15-G** Fix unguarded `a.id.toLowerCase()` in `agentSVG()` — crashes developer face rendering
  - Target: `templates/office.html:4417`
  - Fix: Changed to `(a.id || '').toLowerCase()`

- [x] **P15-H** Fix unguarded `p.cmd.toLowerCase()` in sysinfo — crashes process list rendering
  - Target: `templates/office.html:4707-4708`
  - Fix: Hoisted to `const cmdLower = (p.cmd || '').toLowerCase()`

- [x] **P15-I** Fix `JSON.parse(e.data)` without try/catch — crashes SSE handler on malformed data
  - Target: `templates/office.html:4253`
  - Fix: Wrapped in try/catch with `console.warn`

- [x] **P15-J** Fix unguarded `data.source.toUpperCase()` — crashes task preview
  - Target: `templates/office.html:4993`
  - Fix: Changed to `(data.source || '').toUpperCase()`

- [x] **P15-K** Add null guard to `agentAvatar()` — returns N/A placeholder for missing agent
  - Target: `templates/office.html:4332`
  - Fix: Added `if (!a) return ...` at top

- [x] **P15-L** Fix case-sensitive status check in `agent_manager.py` — only matched exact capital-S "Standby"
  - Target: `engine/agent_manager.py:102`
  - Fix: Changed to `(state.get("status") or "").lower() == "standby"`

- [x] **P15-M** Fix missing `await` on `loadCtrlAgents()`/`loadRuntimeConfig()` in `openCtrl()`
  - Target: `templates/office.html:5408-5411`
  - Fix: Made `openCtrl()` async, added `await`

- [x] **P15-N** Fix missing `await` on `loadRuntimeConfig()`/`loadRuntimeInspector()` in `openConfigModal()`
  - Target: `templates/office.html:5414-5417`
  - Fix: Made `openConfigModal()` async, added `await`

- [x] **P15-O** Fix missing `await` on `loadPromptLibrary()`/`loadPromptSuggestions()` in `openPromptEditor()`
  - Target: `templates/office.html:5425`
  - Fix: Made `openPromptEditor()` async, added `await`

- [x] **P15-P** Fix missing `await` on `loadRuntimeInspector()` in `openRuntimeInspector()`
  - Target: `templates/office.html:5506-5508`
  - Fix: Made `openRuntimeInspector()` async, added `await`

- [x] **P15-Q** Fix missing `await` on `loadGitProjects()`/`loadGitHubReposBrowser()` in `openGitProjectsModal()`
  - Target: `templates/office.html:6396`
  - Fix: Made `openGitProjectsModal()` async, added `await`

- [x] **P15-R** Fix missing `await` on `loadGitProjects()` in `cloneGitProject()`
  - Target: `templates/office.html:6552`
  - Fix: Added `await`

- [x] **P15-S** Fix missing `await` on `loadGitProjects()` in `syncClonedProject()`
  - Target: `templates/office.html:6582`
  - Fix: Added `await`

- [x] **P15-T** Fix missing `await` on `loadGitProjects()` in `deleteClonedProject()`
  - Target: `templates/office.html:6601`
  - Fix: Added `await`

### P16 — Frontend Stability & Visual Selection State

- [x] **P16-A** Add `.agent-card.selected` CSS with cyan border glow
  - Target: `templates/office.html:1449`
  - Fix: Added `.agent-card.selected` and `.agent-card.selected:hover` with primary-color border and box-shadow glow
  - Verify: visual check of card click highlight

- [x] **P16-B** Add `.desk-3d.selected` CSS for 3D desk visual selection
  - Target: `templates/office.html:654`
  - Fix: Added `.desk-3d.selected` with brightness boost and z-index
  - Verify: visual check of desk highlight when dossier is open

- [x] **P16-C** Apply selected class in `renderCards()` based on `_dossierId`
  - Target: `templates/office.html:4565`
  - Fix: Added `if (a.id === _dossierId) card.classList.add('selected')` so cards show selection state across SSE re-renders
  - Verify: selected card persists after SSE push

- [x] **P16-D** Apply selected class in `renderDesks()` based on `_dossierId`
  - Target: `templates/office.html:4488`
  - Fix: Added `if (a.id === _dossierId) el.classList.add('selected')` so 3D desks show selection state
  - Verify: visual check of desk highlight

- [x] **P16-E** Always update `agentData` from SSE even when `hasStateChanged` is false
  - Target: `templates/office.html:4281`
  - Fix: Moved `agentData = next` outside `if (changed)` block so dossier refreshes always use latest data
  - Verify: `python3 -m compileall` (no Python changes)

- [x] **P16-F** Fix `hexToRgb()` crash when color is null/missing
  - Target: `templates/office.html:4551`
  - Fix: Added null/type/length validation guards, returns fallback `'8,180,220'` on invalid input
  - Verify: `renderDesks()` no longer crashes on missing agent color

- [x] **P16-G** Add default color fallback in `agent_manager.py` `get_all_states()`
  - Target: `engine/agent_manager.py:108`
  - Fix: Changed `a.get("color")` to `a.get("color", "#81ecff")` so frontend always receives a valid color
  - Verify: `python3 -m compileall engine/agent_manager.py`

- [x] **P16-H** Add fallback color in `agentSVG()` inline SVG generator
  - Target: `templates/office.html:4394`
  - Fix: Changed `const c = a.color` to `const c = a.color || '#81ecff'`
  - Verify: SVGs render with default cyan color when agent has no configured color

- [x] **P16-I** Add null guards in `agentAvatar()` for `a.id` and `a.color`
  - Target: `templates/office.html:4346-4356`
  - Fix: Added `color` and `seed` local variables with fallbacks, used them instead of raw `a.color`/`a.id`
  - Verify: DiceBear avatars render without JS errors

### P17 — Stability & Error Handling (Frontend + Backend)

- [x] **P17-A** Fix null log entry crash in `updateDossierData()`
  - Target: `templates/office.html:4846-4852`
  - Fix: Added `if (!l) return ''` guard and `const msg = String(l)` to safely handle null/undefined log entries
  - Verify: Visual check of dossier terminal rendering with null log entries
- [x] **P17-B** Add try/catch to `testNotification()` and unhandled fetch calls
  - Target: `templates/office.html:6222-6226`
  - Fix: Wrapped `testNotification()` fetch in try/catch with `console.warn` and user-visible error message
  - Verify: Notification test handles network errors gracefully
- [x] **P17-C** Add SSE `onopen` handler to dismiss reconnection banner immediately
  - Target: `templates/office.html:4254-4266`
  - Fix: Added `_dismissSseWarning()` helper called from both `onopen` and the error timer; banner disappears instantly on reconnect
  - Verify: Reconnection banner dismissed on successful reconnect
- [x] **P17-D** Fix `hasStateChanged()` to compare by agent ID, not array index
  - Target: `templates/office.html:4227-4248`
  - Fix: Build `prevMap` keyed by `a.id` before iterating, so reordered agent arrays don't trigger false state changes
  - Verify: SSE state diff correctly detects changes regardless of agent order
- [x] **P17-E** Fix `_dossierId` overwrite in `loadRunHistory()`
  - Target: `templates/office.html:4892-4893`
  - Fix: Removed redundant `_dossierId = agentId` since it's already set by `openDossier()` caller
  - Verify: Dossier selection state consistent after run history load
- [x] **P17-F** Add try/catch and proper `await` to `selectAgent()` fetch calls
  - Target: `templates/office.html:5928-5977`
  - Fix: Wrapped prompt/docs fetches in try/catch with fallback values; `loadCtrlAgents()` call now properly awaited
  - Verify: Agent selection in control plane handles API failures gracefully
- [x] **P17-G** Add `.agent-card.selected.blocked` CSS rule
  - Target: `templates/office.html:1460-1467`
  - Fix: Added dedicated CSS rule for cards that are both selected and blocked — uses primary border color with gold-tinted shadow
  - Verify: Blocked agent cards show proper visual selection state
- [x] **P17-H** Replace `print()` with `logging` in `agent_manager.py`
  - Target: `engine/agent_manager.py:164,173,199,206,263`
  - Fix: Changed 5 `print()` calls to `logging.info()`/`logging.warning()`/`logging.error()` with structured format strings
  - Verify: `python3 -m compileall engine/agent_manager.py`
- [x] **P17-I** Remove unused `active_labels` variable in `sysinfo.py`
  - Target: `engine/sysinfo.py:77`
  - Fix: Removed dead code — `active_labels` was computed but never read
  - Verify: `python3 -m compileall engine/sysinfo.py`
- [x] **P17-J** Fix `clearAgentRuntime()` async + `agentAction()` catch logging
  - Target: `templates/office.html:5109-5113, 5154-5159`
  - Fix: `clearAgentRuntime()` is now `async` with `await` on `agentAction()`; `agentAction()` catch block logs via `console.warn`
  - Verify: Runtime clearing operations and agent actions have proper error visibility

### P18 — Frontend Selection State, Silent Logging & Code Quality

- [x] **P18-A** Fix `openDossier()` missing `renderCards()`/`renderDesks()` call after setting `_dossierId`
  - Target: `templates/office.html:4892-4897`
  - Fix: Added `renderCards()` and `renderDesks()` calls so card/desk visual `.selected` class updates immediately on click (not just on next SSE push)
  - Verify: Visual check — selected card highlights with cyan border on click

- [x] **P18-B** Fix `closeDossier()` missing `renderCards()`/`renderDesks()` call after clearing `_dossierId`
  - Target: `templates/office.html:4898-4901`
  - Fix: Added `renderCards()` and `renderDesks()` calls so `.selected` class is removed from previous card/desk when dossier modal closes
  - Verify: Visual check — card selection clears on dossier close

- [x] **P18-C** Fix unguarded `a.task` rendering "undefined" in card template
  - Target: `templates/office.html:4605`
  - Fix: Changed `${a.task}` to `${a.task || 'Awaiting directive'}` to match `renderDesks()` behavior
  - Verify: Card task text shows "Awaiting directive" instead of "▹ undefined" when task is null

- [x] **P18-D** Fix `.desk-3d.selected` z-index lower than hover (visual stacking)
  - Target: `templates/office.html:657-660`
  - Fix: Changed z-index from `50` to `101` so selected desks stack above hovered desks; added `.desk-3d.selected:hover` rule
  - Verify: Visual check — selected desk stays on top when hovering other desks

- [x] **P18-E** Add `console.warn` to silent catch blocks in `loadPromptSuggestions()`, `validateCliBadge()`, `saveRuntimeConfig()`
  - Target: `templates/office.html:5593,5836,6247`
  - Fix: Added `console.warn(...)` with error context to each silent catch block
  - Verify: JS errors visible in browser console during development

- [x] **P18-F** Remove redundant function-local imports in `routes.py`
  - Target: `engine/routes.py:779,829`
  - Fix: Removed `import shutil` and `import logging` from function bodies (already at module level)
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P18-G** Add logging to silent `except Exception: pass` blocks across engine
  - Target: `engine/routes.py:663`, `engine/config.py:154,254`, `engine/control_plane.py:437`, `engine/orchestrator.py:142,185`, `engine/tracker_local.py:59`
  - Fix: Added `logging.warning(...)` to each silent except block so errors are visible in production logs
  - Verify: `python3 -m compileall engine/`

- [x] **P18-H** Add `import logging` to module level in `control_plane.py`, `config.py`, `tracker_local.py`
  - Target: `engine/control_plane.py:4`, `engine/config.py:6`, `engine/tracker_local.py:4`
  - Fix: Added missing `import logging` at module level; removed function-local `import logging as _logging` in `control_plane.py`
  - Verify: `python3 -m compileall engine/`

- [x] **P18-I** Fix `print()` → `logging.info()` in `office.py` and remove duplicate `import sys` from method body
  - Target: `office.py:165,239`
  - Fix: Changed `print(f"Agent Control Office Ready at...")` to `logging.info(...)`; removed redundant `import sys` from `handle_error()` method body
  - Verify: `python3 -m compileall office.py`

### P19 — Frontend Stability, Null Safety & Error Logging

- [x] **P19-A** Fix `hasStateChanged()` crash when agent ID is missing from prevMap
  - Target: `templates/office.html:4242`
  - Fix: Added `if (!p) return true;` guard after `const p = prevMap[n?.id]` — `p` is undefined when a new agent appears mid-array at equal length
  - Verify: State diff no longer crashes on agent list changes

- [x] **P19-B** Fix unguarded `r.id.toLowerCase()` crash in log row rendering
  - Target: `templates/office.html:4693`
  - Fix: Changed `r.id.toLowerCase()` to `(r.id || '').toLowerCase()` so null agent IDs don't crash log rendering
  - Verify: Log rows render without JS errors when agent ID is null

- [x] **P19-C** Fix unguarded `a.id` and `a.role` in card template rendering "undefined"
  - Target: `templates/office.html:4603-4604`
  - Fix: Changed `${a.id}` to `${a.id || '???'}` and `${a.role}` to `${a.role || ''}` so missing values don't render "undefined"
  - Verify: Cards render with fallback text instead of "undefined"

- [x] **P19-D** Add `console.warn` to all catch blocks that only showed user feedback
  - Target: `templates/office.html:4941,4998,5115,5544,6178,6434,6512,6628,6653,6675`
  - Fix: Added `console.warn(...)` to 10 catch blocks that previously only showed user-visible errors (innerHTML/alert) without console logging
  - Verify: All API error catch blocks log to console for debugging

### P20 — Frontend-Backend Sync & Card Selection Reliability

- [x] **P20-A** Add `color` and `role` to `hasStateChanged()` comparison
  - Target: `templates/office.html:4248-4249`
  - Fix: Added `if (p.color !== n.color) return true` and `if (p.role !== n.role) return true` so agent color/role changes via control plane trigger card re-render instead of showing stale visual data
  - Verify: Changing agent color/role in control plane immediately updates card visual on SSE push

- [x] **P20-B** Add `renderCards()`/`renderDesks()` to `closeCtrl()`
  - Target: `templates/office.html:5471`
  - Fix: Added `renderCards()` and `renderDesks()` calls before hiding backdrop; also re-opens dossier for previously edited agent via `_lastEditedAgentId` tracking
  - Verify: Closing control plane after editing an agent shows updated cards/desks and re-opens dossier

- [x] **P20-C** Add `renderCards()`/`renderDesks()` to `saveAgent()`, `deleteAgent()`, `duplicateAgent()`
  - Target: `templates/office.html:6230,6244,6262`
  - Fix: Each CRUD operation now calls `renderCards()`/`renderDesks()` to immediately update main UI without waiting for SSE push
  - Verify: Creating/saving/deleting/duplicating an agent immediately reflects in card/desk views

- [x] **P20-D** Harden status comparison with `.toLowerCase()` in `renderCards()` and `updateDossierData()`
  - Target: `templates/office.html:4580,4590-4591,4823-4824`
  - Fix: Changed `a.status === 'Blocked'` to `(a.status || '').toLowerCase() === 'blocked'` and similar for `Working` — prevents silent badge failures if backend casing changes
  - Verify: All status badges render correctly regardless of backend casing

### P21 — Stability, Security & Code Quality (22 fixes)

- [x] **P21-A** Fix case-sensitive `a.status === 'Blocked'` in dossier warning banner
  - Target: `templates/office.html:4835`
  - Fix: Changed to `(a.status || '').toLowerCase() === 'blocked'` — warning banner now appears for lowercase "blocked"
  - Verify: `python3 -m compileall` (HTML is not compiled, visual verification)

- [x] **P21-B** Fix XSS in control plane agent list onclick interpolation
  - Target: `templates/office.html:5967`
  - Fix: Added `encodeURIComponent(a.id)` to inline onclick attribute — prevents JS injection via agent ID with single quotes
  - Verify: HTML inspection

- [x] **P21-C** Fix XSS in all dossier footer onclick handlers
  - Target: `templates/office.html:4887-4896`
  - Fix: Added `encodeURIComponent(a.id)` to all 7 inline onclick handlers (editAgentFromDossier, agentAction, clearAgentRuntime, openProviderTest, openTaskPreview)
  - Verify: HTML inspection

- [x] **P21-D** Wrap `saveAgent()` fetch calls in try/catch
  - Target: `templates/office.html:6205-6229`
  - Fix: Wrapped 3 fetch() calls in try/catch with `console.warn` and user-facing error message via `ctrl-status`
  - Verify: Manual network error test

- [x] **P21-E** Fix `deleteAgent()` leaving stale dossier data
  - Target: `templates/office.html:6232-6246`
  - Fix: Added `if (_dossierId === selectedAgentId) closeDossier()` — closes dossier and clears `_dossierId` on deletion
  - Verify: Visual check of dossier state after agent deletion

- [x] **P21-F** Refresh dossier data after control plane save
  - Target: `templates/office.html:6228`
  - Fix: Added `if (_dossierId) updateDossierData(_dossierId)` after `saveAgent()` — dossier content updates immediately without waiting for SSE
  - Verify: Visual check of dossier after control plane edit

- [x] **P21-G** Fix `closeCtrl()` render order causing card selection flicker
  - Target: `templates/office.html:5465-5472`
  - Fix: Reordered to call `openDossier()` before removing backdrop — eliminates brief frame where no card is selected
  - Verify: Visual check of dossier re-open from control plane

- [x] **P21-H** Fix `_lastEditedAgentId` never updated when selecting different agent in control plane
  - Target: `templates/office.html:5974`
  - Fix: Added `_lastEditedAgentId` update in `selectAgent()` when control plane is open — correct dossier re-opens on close
  - Verify: Visual check of dossier after selecting different agent in control plane

- [x] **P21-I** Make `openDossier()` async with proper `await` on `loadRunHistory()`
  - Target: `templates/office.html:4902-4908`
  - Fix: Changed to `async function` with `await loadRunHistory(id)`
  - Verify: `python3 -m compileall` (HTML is not compiled)

- [x] **P21-J** Add `from __future__ import annotations` to `office.py`
  - Target: `office.py:1`
  - Fix: Added import so type annotations are lazily evaluated (consistent with all other modules)
  - Verify: `python3 -m compileall office.py`

- [x] **P21-K** Fix path traversal vulnerability in `control_plane.py:list_directories()`
  - Target: `engine/control_plane.py:660-668`
  - Fix: Added guard against absolute paths outside `project_root` — resolves absolute path and checks prefix against `project_root.resolve()`
  - Verify: `python3 -m compileall engine/control_plane.py`

- [x] **P21-L** Fix missing timeout on `launchctl list` subprocess in `sysinfo.py`
  - Target: `engine/sysinfo.py:42`
  - Fix: Added `timeout=10` to `subprocess.run(["launchctl", "list"], ...)`
  - Verify: `python3 -m compileall engine/sysinfo.py`

- [x] **P21-M** Fix missing timeout on `id -u` calls in `launchd.py`
  - Target: `engine/launchd.py:9,32`
  - Fix: Added `timeout=10` to both `subprocess.check_output(["id", "-u"], ...)` calls
  - Verify: `python3 -m compileall engine/launchd.py`

- [x] **P21-N** Replace `print()` with `logging.info()` in `runner.py`
  - Target: `runner.py:159,170`
  - Fix: `print(f"Installed...")` → `logging.info(...)`, `print(f"Uninstalled...")` → `logging.info(...)`
  - Verify: `python3 -m compileall runner.py`

- [x] **P21-O** Replace silent `except Exception: pass` with `logging.warning()` in `runner.py`
  - Target: `runner.py:261,270,310,421,466`
  - Fix: Added `logging.warning()` to all 5 silent except blocks with appropriate context
  - Verify: `python3 -m compileall runner.py`

- [x] **P21-P** Replace silent `except Exception: pass` with `logging.warning()` in `routes.py`
  - Target: `engine/routes.py:133,223,327,602`
  - Fix: Added `logging.warning()` to all 4 silent except blocks with appropriate context
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P21-Q** Fix thread-unsafe `os.environ` modification in `handle_post_test_notification`
  - Target: `engine/routes.py:445-471`
  - Fix: Added `_test_notification_lock = threading.Lock()` and `with _test_notification_lock:` to serialize concurrent requests
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P21-R** Add thread-safe lock to `AgentManager.agents` access
  - Target: `engine/agent_manager.py`
  - Fix: Added `_agents_lock = threading.Lock()` and `with self._agents_lock:` around all `self.agents` reads/writes (get_all_states, get_runtime_inspector, perform_action, reload_config)
  - Verify: `python3 -m pytest tests/test_agent_manager.py -v`

- [x] **P21-S** Add thread-safe lock to `MemoryStore` SQLite operations
  - Target: `engine/memory.py`
  - Fix: Added `self._lock = threading.Lock()` and wrapped all write methods + build_context with `with self._lock:`; enabled WAL mode for better concurrent performance
  - Verify: `python3 -m compileall engine/memory.py`

- [x] **P21-T** Replace `print()` with `logging.info()` in `migrate_launchd.py`
  - Target: `migrate_launchd.py:33-60`
  - Fix: All `print()` calls → `logging.info()`/`logging.warning()`/`logging.debug()`; added missing `timeout=10` on `id -u` call; replaced silent `pass` on stderr with `logging.debug()`
  - Verify: `python3 -m compileall migrate_launchd.py`

- [x] **P21-U** Add thread-safe lock to `AgentManager.get_runtime_inspector()` snapshots
  - Target: `engine/agent_manager.py:120`
  - Fix: Added `agent_snapshot = list(self.agents)` pattern with `_agents_lock` for consistent reads during iteration
  - Verify: `python3 -m compileall engine/agent_manager.py`

- [x] **P21-V** Add WAL mode and thread safety to `MemoryStore._add_column_if_missing()`
  - Target: `engine/memory.py:65-69`
  - Fix: Wrapped in `with self._lock:` for consistency with other methods
  - Verify: `python3 -m compileall engine/memory.py`

### P22 — Security, Windows Compatibility & Card Selection Fixes

- [x] **P22-A** Remove dead code block in `templates/office.html` — orphaned `saveAgent()` body outside function at line 6246
  - Target: `templates/office.html:6246-6277`
  - Fix: Removed duplicate `saveAgent()` code that was outside function scope and causing runtime errors
  - Verify: Page loads without JS error on `payload` reference

- [x] **P22-B** Fix `selectAgent()` not updating card/desk visual selection
  - Target: `templates/office.html:6041`
  - Fix: Added `_dossierId = id; renderCards(); renderDesks();` at end of `selectAgent()` so card highlights immediately on agent select
  - Verify: Visual check — card shows `.selected` class when agent is clicked in control plane

- [x] **P22-C** Fix XSS in git project onclick handlers (`syncClonedProject`, `deleteClonedProject`)
  - Target: `templates/office.html:6542,6545`
  - Fix: Added `encodeURIComponent()` to all onclick interpolated parameters
  - Verify: `python3 -m compileall` (HTML is not compiled)

- [x] **P22-D** Fix XSS in git projects innerHTML (`p.name`, `p.branch`, `p.repo`, `p.path`)
  - Target: `templates/office.html:6533-6550`
  - Fix: Wrapped all user-controlled values in `escapeHtml()`
  - Verify: HTML inspection

- [x] **P22-E** Fix XSS in `pollSysInfo()` process/services innerHTML
  - Target: `templates/office.html:4749-4781`
  - Fix: Wrapped `p.cmd`, `p.pid`, `p.cpu`, `p.mem`, `s.name`, `s.pid`, `s.status` in `escapeHtml()`
  - Verify: HTML inspection

- [x] **P22-F** Fix XSS in `renderDesks()` — escape user-controlled fields
  - Target: `templates/office.html:4512-4541`
  - Fix: Escaped `a.id`, `a.task`, `a.task_id`, `a.status` in tooltip/screen/avatar rendering
  - Verify: HTML inspection

- [x] **P22-G** Fix XSS in `renderCards()` — escape user-controlled fields
  - Target: `templates/office.html:4602-4627`
  - Fix: Escaped `a.id`, `a.role`, `a.task`, `a.task_id`, `a.room`, `a.status` in card rendering
  - Verify: HTML inspection

- [x] **P22-H** Fix XSS in GitHub cookie innerHTML (`name`, `login`, `avatarUrl`)
  - Target: `templates/office.html:6407-6410`
  - Fix: Wrapped in `escapeHtml()` for defense-in-depth
  - Verify: HTML inspection

- [x] **P22-I** Fix XSS in folder picker innerHTML (`dir.name`, `dir.path`, `data.path`)
  - Target: `templates/office.html:5933-5934`, `5915`
  - Fix: Wrapped in `escapeHtml()` for all user-controlled values
  - Verify: HTML inspection

- [x] **P22-J** Add escapeHtml to dossier stats status display
  - Target: `templates/office.html:4857`
  - Fix: Wrapped `a.status` in `escapeHtml()` for defense-in-depth
  - Verify: HTML inspection

- [x] **P22-K** Add `newAgentForm()` clearing card/dossier selection state
  - Target: `templates/office.html:6058`
  - Fix: Added `_dossierId = null; renderCards(); renderDesks()` when creating new agent form
  - Verify: Visual check — card selection clears on new agent form

- [x] **P22-L** Add Windows platform compatibility to `engine/sysinfo.py`
  - Target: `engine/sysinfo.py:33-63,66-113`
  - Fix: Added `platform.system()` checks; skip `launchctl list` on non-Darwin; skip `ps aux` on non-Darwin with graceful logging
  - Verify: `python3 -m compileall engine/sysinfo.py`

- [x] **P22-M** Add Windows platform compatibility to `engine/launchd.py`
  - Target: `engine/launchd.py:30-40`
  - Fix: Added `platform.system()` guards in `bootstrap()` and `bootout()` — log warning and return on non-Darwin
  - Verify: `python3 -m compileall engine/launchd.py`

- [x] **P22-N** Add platform-aware plist path in `engine/control_plane.py`
  - Target: `engine/control_plane.py:254`
  - Fix: Use `data/agents/{aid}/service.{aid}.json` fallback on non-Darwin platforms
  - Verify: `python3 -m compileall engine/control_plane.py`

### P23 — Path Traversal Hardening, Windows Compatibility & Frontend Stability (16 fixes)

- [x] **P23-A** Remove unused `import platform` in `engine/config.py`
  - Target: `engine/config.py:7`
  - Fix: Removed `import platform` — used nowhere in the file
  - Verify: `python3 -m compileall engine/config.py`

- [x] **P23-B** Fix path traversal in `routes.py` git clone handler
  - Target: `engine/routes.py:660-662`
  - Fix: Added `.resolve()` + `startswith(project_root)` guard for `target_dir`
  - Verify: `python3 -m pytest tests/test_git_integration.py -v`

- [x] **P23-C** Fix path traversal in `routes.py` git project handler
  - Target: `engine/routes.py:741-743`
  - Fix: Added `.resolve()` + `startswith(project_root)` guard for `path_str`
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P23-D** Fix path traversal in `control_plane.py` auto-clone
  - Target: `engine/control_plane.py:410-412`
  - Fix: Added `.resolve()` + `startswith(project_root)` guard for `target_dir`
  - Verify: `python3 -m pytest tests/test_git_integration.py -v`

- [x] **P23-E** Fix Windows PATH separator in `routes.py`
  - Target: `engine/routes.py:578`
  - Fix: Changed `":".join(path_entries)` → `os.pathsep.join(path_entries)`
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P23-F** Fix Windows PATH separator in `provider_cli.py`
  - Target: `engine/provider_cli.py:104`
  - Fix: Changed `":".join(path_entries)` → `os.pathsep.join(path_entries)`
  - Verify: `python3 -m compileall engine/provider_cli.py`

- [x] **P23-G** Fix dead parameter in `strategies.py`
  - Target: `engine/strategies.py:109-110`
  - Fix: Changed `agent_type: str` → `agent_type: str | None = None`
  - Verify: `python3 -m compileall engine/strategies.py`

- [x] **P23-H** Add Darwin guard in `migrate_launchd.py`
  - Target: `migrate_launchd.py:36`
  - Fix: Added `platform.system() != "Darwin"` early return guard
  - Verify: `python3 -m compileall migrate_launchd.py`

- [x] **P23-I** Remove duplicate avatar block in `renderDesks()` — fixes XSS
  - Target: `templates/office.html:4546-4553`
  - Fix: Removed orphaned duplicate avatar div that used unescaped `${a.id}`
  - Verify: Visual check of desk rendering

- [x] **P23-J** Fix XSS in dossier status badge — `escapeHtml(a.status)`
  - Target: `templates/office.html:4842`
  - Fix: Changed to `escapeHtml((a.status || '').toUpperCase())`
  - Verify: Visual check of dossier status display

- [x] **P23-K** Fix XSS in dossier clear_cooldown onclick — `encodeURIComponent(a.task_id)`
  - Target: `templates/office.html:4901`
  - Fix: Changed to `encodeURIComponent(a.task_id || '')`
  - Verify: HTML inspection

- [x] **P23-L** Fix CSS injection via `a.color` in `renderDesks()`
  - Target: `templates/office.html:4503,4531,4538-4539,4542`
  - Fix: Added `const color = a.color || '#81ecff'` fallback; use `color` instead of `a.color` in inline styles
  - Verify: Visual check of desk rendering with missing color

- [x] **P23-M** Fix `closeCtrl()` missing async/await
  - Target: `templates/office.html:5477`
  - Fix: Made `async` and added `await` on `openDossier()`
  - Verify: Visual check of dossier state after control plane close

- [x] **P23-N** Fix `folderUp()` missing async/await
  - Target: `templates/office.html:5943`
  - Fix: Made `async` and added `await` on `renderFolderPicker()`
  - Verify: Visual check of folder picker navigation

- [x] **P23-O** Fix `addKvRow()` use `escapeHtml()` for safety
  - Target: `templates/office.html:5355`
  - Fix: Changed to `escapeHtml(String(value))` instead of only `replace(/"/g, ...)`
  - Verify: `python3 -m compileall` (HTML is not compiled)

- [x] **P23-P** Add try/catch to `deleteAgent()`, `duplicateAgent()`, `loadRuntimeConfig()`, `browseDirs()`, `persistPromptSuggestions()`
  - Target: 5 functions across `templates/office.html`
  - Fix: Wrapped all fetch calls in try/catch with `console.warn`
  - Verify: Visual check of error handling in control plane

### P24 — Stability, XSS Hardening & Production Readiness (38 fixes)

- [x] **P24-A** Fix `defaultProjectsParentPath` ReferenceError in `onRepoUrlInput()` — undefined variable crashed repo URL auto-folder-name
  - Target: `templates/office.html:6628`
  - Fix: Read parent path from `git-projects-parent-path` input element instead of undefined variable
  - Verify: `python3 -m compileall`

- [x] **P24-B** Add null guard in SSE `onmessage` — `.filter(Boolean)` before forEach prevents crash on null entries
  - Target: `templates/office.html:4288`
  - Fix: Added `(next || []).filter(Boolean).forEach(...)` so null array entries don't crash
  - Verify: Visual check of SSE handler with malformed data

- [x] **P24-C** Add null guard in `renderDesks()` — `if (!a) return` prevents crash on null agentData entries
  - Target: `templates/office.html:4501`
  - Fix: Added early return for null entries at loop top

- [x] **P24-D** Add null guard in `renderCards()` — `if (!a) return` prevents crash on null agentData entries
  - Target: `templates/office.html:4584`
  - Fix: Added early return for null entries at loop top

- [x] **P24-E** Fix XSS in log row — `r.id` not escaped in agent span and data-id attribute
  - Target: `templates/office.html:4702-4705`
  - Fix: Wrapped `r.id` in `escapeHtml()` for both innerHTML and data attribute
  - Severity: **HIGH**

- [x] **P24-F** Fix XSS in prompt suggestion select — `s.name` rendered without escape
  - Target: `templates/office.html:5588`
  - Fix: Changed to `escapeHtml(s.name)` in innerHTML
  - Severity: **HIGH**

- [x] **P24-G** Fix XSS in prompt library list — `p.name` and `p.path` not escaped
  - Target: `templates/office.html:5736-5737`
  - Fix: Wrapped in `escapeHtml()`
  - Severity: **HIGH**

- [x] **P24-H** Fix XSS in task modal — `id` not escaped in innerHTML
  - Target: `templates/office.html:5159`
  - Fix: Changed to `escapeHtml(id)`
  - Severity: **HIGH**

- [x] **P24-I** Fix XSS in git projects error — `data.error` and `e` not escaped
  - Target: `templates/office.html:6552,6556`
  - Fix: Wrapped in `escapeHtml()`
  - Severity: **HIGH**

- [x] **P24-J** Fix XSS in provider test error — `data.error` and `e.message` not escaped
  - Target: `templates/office.html:4991,5013`
  - Fix: Wrapped in `escapeHtml()`
  - Severity: **HIGH**

- [x] **P24-K** Fix XSS in prompt var preview error — `data.error` and `e.message` not escaped
  - Target: `templates/office.html:5546,5571`
  - Fix: Wrapped in `escapeHtml()`
  - Severity: **HIGH**

- [x] **P24-L** Fix XSS in prompt variable rendering — `v.var`, `val`, `v.source` not escaped
  - Target: `templates/office.html:5526-5528`
  - Fix: Wrapped all 3 variables in `escapeHtml()`
  - Severity: **HIGH**

- [x] **P24-M** Fix XSS in run history error — `e.message` not escaped
  - Target: `templates/office.html:4953`
  - Fix: Changed to `escapeHtml(e.message)`
  - Severity: **HIGH**

- [x] **P24-N** Fix XSS in GitHub repos error — `e.message` not escaped
  - Target: `templates/office.html:6608`
  - Fix: Changed to `escapeHtml(e.message)`
  - Severity: **HIGH**

- [x] **P24-O** Fix XSS in runtime inspector error — `data.error` not escaped
  - Target: `templates/office.html:6349`
  - Fix: Changed to `escapeHtml(String(data.error))`
  - Severity: **HIGH**

- [x] **P24-P** Fix CSS injection via `a.color` in `agentAvatar()` — color used directly in inline style
  - Target: `templates/office.html:4366-4379`
  - Fix: Added `isValidHex()` validation function; fallback to `#81ecff` for invalid colors; `escapeHtml()` for alt text
  - Severity: **HIGH**

- [x] **P24-Q** Fix unguarded `tool.toUpperCase()` in `updateCliDocsLinks()` — crashes if tool is undefined
  - Target: `templates/office.html:5827,5832`
  - Fix: Changed to `(tool || '').toUpperCase()`
  - Severity: MEDIUM

- [x] **P24-R** Fix `id.replace('-', '')` only replacing first dash in dossier UID
  - Target: `templates/office.html:4831`
  - Fix: Changed to `id.replace(/-/g, '')` for global replace
  - Severity: LOW

- [x] **P24-S** Fix `--danger` and `--accent-orange` CSS variables not defined in `:root`
  - Target: `templates/office.html:19-40`
  - Fix: Added `--danger: #e74c3c` and `--success: #27ae60` to `:root`; changed `--accent-orange` reference to `--gold`
  - Severity: MEDIUM

- [x] **P24-T** Remove dead code `agentSVG()` function — never called anywhere
  - Target: `templates/office.html:4412-4496`
  - Fix: Removed entire dead function (221 lines)
  - Severity: LOW

- [x] **P24-U** Replace local `esc()` function with global `escapeHtml()` in `loadRuntimeInspector()`
  - Target: `templates/office.html:6323-6353`
  - Fix: Replaced inline `esc` with `escapeHtml` for full XSS protection (including `'` escaping); added `.filter(Boolean)` guard for null events
  - Severity: MEDIUM

- [x] **P24-V** Fix duplicate `@dataclass`/`field` import missing in `config.py` — pre-existing bug causing ImportError
  - Target: `engine/config.py:9`
  - Fix: Added `from dataclasses import dataclass, field`
  - Verify: `python3 -m pytest tests/ -v`

- [x] **P24-W** Fix missing timeout on `subprocess.Popen` in `agent_manager.py` — 3 Popen calls without timeout
  - Target: `engine/agent_manager.py:201,216,242`
  - Fix: Added `proc.communicate(timeout=N)` with `subprocess.TimeoutExpired` handler + `_terminate_process_group()`; added module-level `_terminate_process_group` helper function
  - Severity: **CRITICAL**

- [x] **P24-X** Fix missing thread-safe lock on `MemoryStore` read methods
  - Target: `engine/memory.py:236-273`
  - Fix: Wrapped `get_agent_latest_event()`, `get_recent_runs()`, `get_metrics()` in `with self._lock:`
  - Severity: **HIGH**

- [x] **P24-Y** Fix bare `except OSError: pass` in `lockfile.py` — silent error swallowing
  - Target: `engine/lockfile.py:28-29`
  - Fix: Added `logging.warning()` with context; added `import logging`
  - Severity: **HIGH**

- [x] **P24-Z** Fix `suppress(Exception)` in `agent_manager.py` bootout — swallows all errors silently
  - Target: `engine/agent_manager.py:298`
  - Fix: Replaced with try/except + `logging.warning(..., exc_info=True)`
  - Severity: HIGH

- [x] **P24-AA** Fix `suppress(Exception)` in `routes.py` OAuth cookie parser — swallows all parse errors
  - Target: `engine/routes.py:903`
  - Fix: Replaced with try/except + `logging.warning(..., exc_info=True)`
  - Severity: HIGH

- [x] **P24-AB** Fix function-local `import sqlite3` in `routes.py:handle_get_agent_runs()`
  - Target: `engine/routes.py:276`
  - Fix: Moved to module-level imports
  - Severity: MEDIUM

- [x] **P24-AC** Fix f-string in `logging.debug()` in `handle_get_stream()` — always-formatted string
  - Target: `engine/routes.py:44-45`
  - Fix: Changed to lazy `%s` formatting
  - Severity: LOW

- [x] **P24-AD** Fix thread-unsafe `os.environ` mutation in `config.py:_load_env_file()`
  - Target: `engine/config.py:228-236`
  - Fix: Added `_environ_lock = threading.Lock()`; batch-read env file first, then write under lock
  - Severity: **HIGH**

- [x] **P24-AE** Fix `print()` → `logging.info()` in `runner.py --list` output
  - Target: `runner.py:523-528`
  - Fix: Changed format-string print to `logging.info()` with `%s` format
  - Severity: LOW

- [x] **P24-AF** Fix unguarded `encodeURIComponent(h)` in timeline — null history entries produce "null" string
  - Target: `templates/office.html:4857`
  - Fix: Changed to `encodeURIComponent(String(h))`
  - Severity: LOW

### P25 — Stability, Windows Compatibility & Card Selection Fixes (18 fixes)

- [x] **P25-A** Fix missing `import sqlite3` in `config.py` — CRITICAL NameError at runtime
  - Target: `engine/config.py:151`
  - Fix: Added `import sqlite3` at module level
  - Verify: `python3 -c "from engine.config import load_registry"`

- [x] **P25-B** Fix path traversal for relative paths in `control_plane.py:list_directories()`
  - Target: `engine/control_plane.py:667-672`
  - Fix: Moved `.resolve()` startswith guard to apply to both absolute and relative paths
  - Verify: `python3 -m compileall engine/control_plane.py`

- [x] **P25-C** Add missing thread locks to `memory.py:is_in_cooldown()`, `get_kv()`, `close()`
  - Target: `engine/memory.py:75,186-198`
  - Fix: Wrapped all 3 methods in `with self._lock:`
  - Verify: `python3 -m compileall engine/memory.py`

- [x] **P25-D** Fix `routes.py` OAuth cookie parser — `cookie` variable undefined after bare except
  - Target: `engine/routes.py:903-909`
  - Fix: Moved `cookie = None` init outside try block
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P25-E** Fix `session.py:_write()` thread safety — add `threading.Lock()`
  - Target: `engine/session.py:151-157`
  - Fix: Added `self._lock = threading.Lock()` and wrapped `_write()` body
  - Verify: `python3 -m compileall engine/session.py`

- [x] **P25-F** Fix `notifications.py` retry reused HTTP connection after partial read
  - Target: `engine/notifications.py:56-60`
  - Fix: Added `conn.close()` and create new connection for retry
  - Verify: `python3 -m compileall engine/notifications.py`

- [x] **P25-G** Fix Windows compatibility in `provider_cli.py` — `/bin/sh`, `os.getpgid`, `os.killpg`
  - Target: `engine/provider_cli.py:69,117,259-265`
  - Fix: Added `_shell_command()` helper, `_terminate_process_platform()` with `platform.system()` guards
  - Verify: `python3 -m compileall engine/provider_cli.py`

- [x] **P25-H** Fix Windows compatibility in `routes.py` — `/bin/sh`, `os.killpg`
  - Target: `engine/routes.py:596,608`
  - Fix: Added `_shell_command()` and `_kill_process_platform()` with Windows fallback
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P25-I** Fix Windows compatibility in `agent_manager.py` — `os.getpgid`, `os.killpg`
  - Target: `engine/agent_manager.py:28-33`
  - Fix: Added `platform.system() == "Windows"` guard with `proc.terminate()`/`proc.kill()` fallback
  - Verify: `python3 -m compileall engine/agent_manager.py`

- [x] **P25-J** Add refreshAgentStates() API + frontend handler for immediate card update after save
  - Target: `engine/routes.py:121-123`, `templates/office.html:6218-6228`
  - Fix: Added `GET /api/agents/states` endpoint and `refreshAgentStates()` function
  - Verify: `python3 -m compileall engine/routes.py`

- [x] **P25-K** Add `refreshAgentStates()` calls to `closeCtrl()`, `deleteAgent()`, `duplicateAgent()`
  - Target: `templates/office.html:5439,6255,6280`
  - Fix: Main UI cards update immediately after CRUD operations, not just on next SSE push
  - Verify: Visual check of card state after control plane operations

- [x] **P25-L** Increase `ps aux` timeout from 3s to 10s in `sysinfo.py`
  - Target: `engine/sysinfo.py:86`
  - Fix: Changed from `timeout=3` to `timeout=10` to prevent TimeoutExpired on loaded systems
  - Verify: `python3 -m compileall engine/sysinfo.py`

- [x] **P25-M** Fix `plist.py` keep_alive_dict — infinite restart loop when `keep_alive=True`
  - Target: `engine/plist.py:83-89`
  - Fix: Use `<true/>` for True, `<false/>` for False, only use SuccessfulExit for dict configs
  - Verify: `python3 -m compileall engine/plist.py`

- [x] **P25-N** Fix `provider_claude.py:_build_command()` passing entire prompt as CLI arg (ARG_MAX risk)
  - Target: `engine/provider_claude.py:42,122-134`
  - Fix: Use `input=prompt` in subprocess.run() instead of appending to command list
  - Verify: `python3 -m compileall engine/provider_claude.py`

- [x] **P25-O** Fix hardcoded `:` PATH separator in `provider_claude.py:_build_env()`
  - Target: `engine/provider_claude.py:138`
  - Fix: Changed to `os.pathsep.join()` for Windows compatibility
  - Verify: `python3 -m compileall engine/provider_claude.py`

- [x] **P25-P** Fix `orchestrator.py:_run_git()` empty cwd fallback
  - Target: `engine/orchestrator.py:251-258`
  - Fix: Fall back to `None` (default cwd) when `target_repo_dir` is empty/`.`
  - Verify: `python3 -m compileall engine/orchestrator.py`

## 5. Git Flow

Mandatory sequence — deviation is a BLOCKER:

```bash
git status
git status --porcelain              # Check for unrelated staged changes
git checkout main                   # Or develop
git pull origin main
git checkout {issue-id} 2>/dev/null || git checkout -b {issue-id}
git merge main --no-edit
```

Then after the change:

```bash
# Stage ONLY task-relevant files — never use git add -A or git add .
git add <specific-file-1> <specific-file-2>
git status --porcelain              # Confirm only intended files are staged
git commit -m "<type>(<scope>): <description>"
```

---

## 6. Scope Boundaries

### You MAY touch

```
office.py
runner.py
engine/*.py
engine/prompts/*.md
templates/            ← new directory from P0-A
tests/                ← new directory from P3
AGENTS.md             ← to mark catalog items complete or add new items
ARCHITECTURE.md       ← to reflect structural changes
```

### You MUST NEVER touch

```
desktop/              ← Tauri app — completely out of scope
.git/                 ← version control internals
registry.json         ← manual edit only, not agent territory
*.env files           ← secrets
engine/data/          ← runtime database — read only for diagnostics
CI/CD pipeline files  ← no agent access
AGENTS.policy.json    ← machine policy — only update if governance rules change
```

### Forbidden Git Commands

```bash
git add -A            # stages ALL changes — FORBIDDEN
git add .             # same — FORBIDDEN
git reset --hard      # destroys uncommitted work — FORBIDDEN
git push --force      # rewrites history — FORBIDDEN
git rebase -i         # interactive rebase — FORBIDDEN
```

---

## 7. Architecture Rules

- Keep the runtime unified under `engine/`.
- Do not recreate duplicated per-agent Python module trees.
- Prefer shared adapters and config-driven behavior over agent-specific scripts.
- Treat `registry.json` as legacy compatibility; the control plane is DB-first where implemented.
- Runtime state must be structured in SQLite and model objects — not inferred from logs when a better source exists.
- Logs are useful for display and diagnostics, but must not be the primary state contract.
- After P0 decomposition: `office.py` must remain a thin server shell under 300 lines.

---

## 8. Validation Requirements (Pre-Commit Gates)

Run ALL of the following before committing any Python change:

```bash
# 1. Syntax check — all touched Python files
python3 -m compileall office.py runner.py engine/

# 2. Import check — engine package must import cleanly
python3 -c "import engine; print('engine OK')"

# 3. Import check — office.py top-level imports must not crash
python3 -c "import importlib.util; spec = importlib.util.spec_from_file_location('office', 'office.py'); mod = importlib.util.module_from_spec(spec)"

# 4. For narrow edits, compile only the touched files
python3 -m compileall <changed-file>.py
```

If any gate fails:

- Do NOT commit
- Fix the failure first
- Document the root cause in your report

---

## 9. Commit Message Format

```
<type>(<scope>): <short description>

type:  feat | fix | refactor | docs | test | chore | perf | extract
scope: office | runner | engine | config | orchestrator | tracker | provider | tests
```

Examples:

```
extract(engine): move OfficeEngine to engine/office_engine.py
refactor(runner): deduplicate setup logic into _setup_agent_env helper
feat(office): add /api/health endpoint
fix(provider_cli): kill child process tree on timeout
test(office_engine): add unit tests for parse_db_state and parse_log
```

---

## 10. Output Format (After Each Catalog Item)

After completing a catalog item, leave a summary containing:

1. **Item completed**: e.g. `P0-B: OfficeEngine extracted`
2. **Files changed**: list with line-count delta
3. **Verification run**: exact commands run and output snippet
4. **Catalog update**: confirm the item is marked `[x]`
5. **Next item**: which catalog item is next

---

## 11. UI Guidelines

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

---

## 12. Provider Rules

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
3. Provider runs should capture available runtime metadata: session id, workdir, model, provider, sandbox, approval mode, and exit code.
4. CLI child processes must be cleaned up after success, failure, or timeout.

---

## 13. Task Source Rules

Current baseline:

- Linear works.
- Local task folder flow needs end-to-end validation (catalog item P3-A).
- GitHub task flow needs end-to-end validation (catalog item P3-B).

Do not mark a provider run as `success` if tracker updates fail in a way that prevents the required workflow from completing. Use `blocked` for environment, credential, permission, or external-system constraints.

---

## 14. Git Workflow Safety

Agents operating on target repositories must not stage unrelated user changes.

Prompt/runtime rules must enforce:

- Do not use global `git add -A`.
- Check `git status --porcelain` before staging.
- Stage only files changed for the current task.
- Do not revert or reset unrelated work.
- If no task-relevant files are staged, do not commit.
- Treat `.git/index.lock: Operation not permitted` as an environment blocker.

---

## 15. Runtime Data

Agent runtime state lives under:

```
data/agents/<agent_id>/
```

Common files:

- `state.db`
- `.lock`
- log files
- local task files

The Runtime Inspector must make these visible without requiring manual file inspection.

---

## 16. Notifications

Telegram notifications are supported through:

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_CHAT_ID`

Secrets must be read from configured secrets/runtime env where available, not only from the parent shell.

---

## 17. Roadmap Priorities

Near-term priorities aligned to catalog:

1. Complete P0 decomposition of `office.py`
2. Validate Claude CLI provider execution (P2-B → provider_cli hardening)
3. Validate Gemini CLI provider execution
4. Complete P3-A: validate local task source
5. Complete P3-B: validate GitHub task source
6. Create full `office.py` feature parity checklist for Tauri (Phase 3 of ROADMAP.md)
7. Design Rust/Go core boundaries (Phase 4)
8. Begin Tauri desktop migration (Phase 5)

---

## 18. Communication

When reporting work:

- Be concise.
- Mention changed files with line-count delta.
- Mention verification commands run.
- State blockers directly.
- Use the Output Format from §10.

---

## 19. Important Files Reference

| File | Purpose |
|---|---|
| `README.md` | Project overview and usage |
| `ROADMAP.md` | Future work and migration phases |
| `ARCHITECTURE.md` | Architecture notes |
| `AGENTS.policy.json` | Machine-readable policy constraints |
| `agent-guard.sh` | Pre-commit enforcement script |
| `office.py` | Current UI/API implementation (pending decomposition) |
| `runner.py` | Agent process loop |
| `engine/control_plane.py` | Agent/settings/secrets/prompt management |
| `engine/orchestrator.py` | Task cycle execution |
| `engine/provider_cli.py` | Generic CLI provider |
| `engine/tracker_local.py` | Local task folder source |
| `engine/prompts/` | Default prompt files |
| `data/agents/<agent_id>/state.db` | Runtime state per agent |

---

## 20. Skills

Skills are reusable units of work that can be invoked by agents. They are composable and configurable through prompts and settings.

Available skills (in `.agents/skills/`):

- `angular-rxjs-patterns` — RxJS patterns in Angular applications
- `calling-rust-from-tauri-frontend` — invoking Rust from Tauri frontend
- `find-skills` — discover and install agent skills
- `frontend-design` — UI design principles for the control plane
- `grill-me` — stress-test a plan through relentless questioning
- `grill-with-docs` — stress-test against existing domain model and docs
- `improve-codebase-architecture` — find architecture improvement opportunities
- `rxjs-like-a-pro` — advanced idiomatic RxJS
- `shadcn` — shadcn/ui component library integration
- `tailwind-v4-shadcn` — Tailwind CSS v4 with shadcn best practices
- `tanstack-query-best-practices` — TanStack Query caching and state patterns
- `tauri-v2` — Tauri v2 development and IPC patterns
- `tdd` — test-driven development with red-green-refactor
- `to-prd` — prepare context into a PRD and publish to issue tracker
- `typescript-advanced-types` — advanced TypeScript type system
- `vercel-react-best-practices` — React/Next.js performance on Vercel
- `zustand` — Zustand state management patterns
