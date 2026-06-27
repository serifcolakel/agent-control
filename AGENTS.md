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
| `office.py` | Local console HTTP server entrypoint and request dispatcher (~250 lines) |
| `runner.py` | Agent runtime entrypoint and loop |
| `engine/` | Shared runtime: config, orchestration, providers, trackers, memory, notifications, launchd, office_engine, agent_manager, sysinfo, routes |
| `assets/` | Frontend static files: CSS and JS assets |
| `templates/` | Frontend HTML templates |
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
- After completing an item, document it in [HISTORY.md](file:///Users/serifcolakel/Projects/agent-control/HISTORY.md) and commit.
- If a task reveals a new improvement opportunity, append it to [ROADMAP.md](file:///Users/serifcolakel/Projects/agent-control/ROADMAP.md) before continuing.
- Never silently skip an item — either complete it or document the blocker clearly.

---

## 4. Improvement Catalog

All completed and historic catalog items (P1 through P25) have been moved to [HISTORY.md](file:///Users/serifcolakel/Projects/agent-control/HISTORY.md) to keep this governance document token-efficient and lightweight.

Please add new tasks and roadmap goals directly to [ROADMAP.md](file:///Users/serifcolakel/Projects/agent-control/ROADMAP.md).

---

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
assets/
templates/
tests/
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
