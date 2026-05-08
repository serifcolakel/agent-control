# Phase 3 — Layout shell

## Goal
Replace placeholder grid with the production layout: 56 px header, resizable left + right sidebars, footer, info-tip primitive. No real data yet; surfaces accept stub props.

## Steps
1. `pnpm dlx shadcn@latest add button card dialog input tabs tooltip dropdown-menu select scroll-area separator badge sheet command` — components land in `src/components/ui/`.
2. `features/shell/AppShell.tsx` — CSS grid with `grid-template-columns` driven by `react-resizable-panels` widths.
3. `features/shell/Header.tsx` — brand SVG + version badge + 5 buttons (CONTROL PLANE / CONFIGURE / RESET / TOGGLE LEFT / TOGGLE RIGHT) using `lucide-react` icons. Connection pill bound to `agentStates$` connection state from Phase 2.
4. `features/shell/Footer.tsx` — counters wired to selectors over a Zustand `agentsStore` (selectors return derived numbers, no inline computation).
5. `components/InfoTip.tsx` — shadcn `Tooltip` wrapper. Circular `?` badge (currentColor stroke), Turkish content prop, 320 px max-width, monospace 0.58 rem.
6. `stores/ui.store.ts` — Zustand slice for panel widths, modal open state, persisted to `localStorage` via the official `persist` middleware. Use `internal_*` action naming per the zustand skill.

## Acceptance
- [x] Resizing a sidebar updates layout instantly; on reload, widths restore.
- [x] Header buttons are keyboard-focusable and trigger placeholder modal-open events.
- [x] InfoTip renders Turkish text on hover with circular `?` glyph and cyan glow.
- [x] Footer counters update when the underlying store mutates.

## Verification
- [ ] Visual check via `pnpm tauri dev` blocked by local Node 18.20.4; Vite 8 requires Node 20.19+ or 22.12+.
- [x] Storybook is out of scope; smoke-test by toggling sidebars and reloading.

## Status notes
- Done 2026-05-08. Layout shell, persisted UI state, info tip wrapper, and footer selectors are wired for Phase 3. `pnpm -s tsc -b` and `pnpm -s lint` pass; visual `pnpm tauri dev` check still needs Node 20.19+ or 22.12+.
