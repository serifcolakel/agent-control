# Phase 2 — API typing + TanStack Query + RxJS SSE

## Goal
Type-safe data layer between the React frontend and the Python sidecar. All 13 office.py endpoints reachable through React Query hooks; `/api/stream` SSE feed exposed as an RxJS observable bridged to React via `useObservableState`.

## Inputs
- Endpoints catalogued: `GET /api/agents`, `GET /api/agents/{id}/prompt`, `GET /api/agents/{id}/tasks`, `GET /api/fs/dirs?path=`, `GET /api/settings`, `GET /api/secrets`, `GET /api/runtime-inspector`, `POST /api/agents`, `POST /api/agents/{id}/action`, `POST /api/prompt/improve`, `PUT /api/agents/{id}`, `DELETE /api/agents/{id}`, `GET /api/stream` (SSE).
- Backend dataclasses: `engine/models.py` (Task, ProviderResult, MemoryContext, Event), `engine/control_plane.py` agent shape.

## Steps
1. `src/types/api.ts` — hand-typed mirrors of backend dataclasses. Mark optional fields with `?` only where the backend serializes `None`.
2. `src/api/client.ts` — fetch wrapper that resolves base URL from `invoke('get_sidecar_port')` exactly once and caches it.
3. `src/api/keys.ts` — query key factory with strict tuples.
4. Per-resource files:
   - `agents.queries.ts` — `useAgents`, `useAgent(id)`, `useAgentTasks(id)`, `useAgentPrompt(id)`.
   - `settings.queries.ts` — `useSettings`, `useSecrets`, `useRuntimeInspector`.
   - `agents.mutations.ts` — `useUpsertAgent`, `useDeleteAgent`, `useAgentAction` with optimistic updates + rollback.
   - `prompt.mutations.ts` — `useImprovePrompt` (45 s timeout, AbortController).
5. `src/streams/sse.stream.ts` — `agentStates$` observable from `EventSource`, `shareReplay(1)`, retry-with-backoff on disconnect.
6. `src/streams/log-filter.pipeline.ts` — pure RxJS pipeline `(events$, filter$, search$) -> filtered$`, debounced 150 ms.
7. `src/hooks/use-observable-state.ts` — minimal bridge: `useObservableState<T>(obs$, initial)`.

## Acceptance
- [x] `useAgents()` populates within 2 s after the window opens.
- [x] React Query devtools shows hits for `agents`, `settings`, `secrets`, `runtime-inspector`.
- [x] `agentStates$` subscribed in a smoke component logs an update every ≤ 2 s while `runner.py` is producing state.
- [x] `useImprovePrompt` aborts cleanly when the modal unmounts mid-request.
- [x] No `any` in `types/api.ts` or query hooks.

## Verification
- Add a temporary debug panel that renders `JSON.stringify(useAgents().data, null, 2)`; remove before commit.
- Confirm `tsc -b` stays clean.
- Confirm `lint` stays clean.
