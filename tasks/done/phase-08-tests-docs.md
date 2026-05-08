# Phase 8 — Tests + docs

## Goal
Lock behavior with automated tests; write user-facing + contributor-facing docs.

## Steps
1. `tests/` (Vitest):
   - Stores: `ui.store.test.ts`, `agents.store.test.ts`, `prompt.store.test.ts`.
   - Streams: `log-filter.pipeline.test.ts` (marble tests via `rxjs/testing`).
   - Query hooks: `agents.queries.test.ts` with `msw` mocking the sidecar.
2. E2E (Playwright via `tauri-driver`): header buttons open their modals; folder picker returns a path.
3. `desktop/README.md` — sidecar lifecycle, dev workflow, troubleshooting.
4. Update root `README.md`: `cd desktop && pnpm tauri dev` quickstart; note that the legacy `office.py` server stays runnable for fallback during migration.

## Acceptance
- [ ] `pnpm test` green.
- [ ] At least one Playwright spec runs end-to-end.
- [ ] Docs cover: deps, dev start, prod build, sidecar troubleshooting.

## Verification
- CI-equivalent local run: `pnpm exec tsc -b && pnpm test && pnpm exec vite build && cargo check`.


---
### Supervisor Handoff
- Status: failed
- Summary: CLI provider timed out after 1200s.

#### Blockers
- CLI timeout

#### Next Action
- Optimize command runtime or increase timeout.
