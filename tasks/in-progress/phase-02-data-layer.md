# Phase 2 — API typing + TanStack Query + RxJS SSE

## Goal
Type-safe data layer between the React frontend and the Python sidecar. All 13 office.py endpoints reachable through React Query hooks; `/api/stream` SSE feed exposed as an RxJS observable bridged to React via `useObservableState`.

## Inputs
- Endpoints catalogued: `GET /api/agents`, `GET /api/agents/{id}/prompt`, `GET /api/agents/{id}/tasks`, `GET /api/fs/dirs?path=`, `GET /api/settings`, `GET /api/secrets`, `GET /api/runtime-inspector`, `POST /api/agents`, `POST /api/agents/{id}/action`, `POST /api/prompt/improve`, `PUT /api/agents/{id}`, `DELETE /api/agents/{id}`, `GET /api/stream` (SSE).
- Backend dataclasses: `engine/models.py` (Task, ProviderResult, MemoryContext, Event), `engine/control_plane.py` agent shape.

## Steps
1. `src/types/api.ts` — zod schema-base mirrors of `office.py` response contracts; TS types derived via `z.infer`.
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
- [x] `useAgents()` wiring complete in `App`; query renders agent count in header.
- [x] React Query hooks wired: `agents`, `settings`, `secrets`, `runtime-inspector`.
- [x] `agentStates$` subscribed via `useObservableState` and reflected in UI counters.
- [x] `useImprovePrompt` supports AbortController cleanup on unmount.
- [x] No `any` in `types/api.ts` or query hooks.

## Verification
- Add a temporary debug panel that renders `JSON.stringify(useAgents().data, null, 2)`; remove before commit.
- [x] `pnpm -s tsc -b` stays clean.
- [x] `pnpm -s lint` (`tsc --noEmit`) stays clean.

## Status notes
- Reference contract fixed to `office.py` endpoints (`/api/agent/:id/action`, `/api/agents/:id/prompt`, `/api/fs/dirs`, `/api/runtime-inspector`, `/api/stream`).
- Added:
  - `desktop/src/types/api.ts`
  - `desktop/src/api/client.ts`
  - `desktop/src/api/keys.ts`
  - `desktop/src/api/agents.queries.ts`
  - `desktop/src/api/settings.queries.ts`
  - `desktop/src/api/agents.mutations.ts`
  - `desktop/src/api/prompt.mutations.ts`
  - `desktop/src/streams/sse.stream.ts`
  - `desktop/src/streams/log-filter.pipeline.ts`
  - `desktop/src/hooks/use-observable-state.ts`
- Updated:
  - `desktop/src/app.tsx` to consume TanStack Query + RxJS stream.
