# Phase 4 — Dashboard surfaces

## Goal
Populate left/right sidebars + center event log with live data driven by Phase 2 hooks and streams.

## Steps
1. **Left sidebar widgets** (`features/dashboard/left/`):
   - `SystemMonitor.tsx` — battery / RAM / CPU bars. Add Tauri commands `sys_battery`, `sys_mem`, `sys_cpu` (Rust → `sysinfo` crate). Poll every 2 s via React Query.
   - `AgentProcesses.tsx` — list from `/api/runtime-inspector`.
   - `NativeServices.tsx` — launchd on macOS, no-op stub elsewhere (gated by `cfg!(target_os)` in a Tauri command).
   - `Sessions.tsx` — clickable session cards (data from store).
   - `GitStatus.tsx` — branch + changed files (Rust `git_status` command).
2. **Right sidebar** (`features/dashboard/right/AgentStateList.tsx`) — agent cards driven by `agentStates$`. Status pill, task preview, file path, icon row. Virtualized via `@tanstack/react-virtual` once count > 20.
3. **Event log** (`features/dashboard/center/EventLog.tsx`):
   - Filter pills (ALL / PRE / POST / AGENT) via shadcn `ToggleGroup`.
   - Search input piped through `log-filter.pipeline.ts` (debounce 150 ms).
   - Virtualized list rendering monospace rows.
4. **Music widget** (`features/dashboard/center/MusicWidget.tsx`) — YouTube iframe + custom controls; pure UI.
5. **Clock + System Active badges** — pure CSS animations (`animate-clock-tick`, `animate-pulse-cyan`).

## Acceptance
- [ ] With `runner.py` running on a real agent, agent state cards refresh ≤ 2 s.
- [ ] Filtering "AGENT" hides PRE/POST rows immediately; search narrows in real time.
- [ ] System monitor bars track local CPU within ±5 %.
- [ ] Music widget plays + pauses + scrubs.

## Verification
- Run a known agent through `runner.py --once`, watch event log populate.
- `top` cross-check for CPU bar accuracy.
