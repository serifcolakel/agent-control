# Phase 0 — Bootstrap Tauri + React + TS scaffold

## Goal
Stand up `desktop/` with Tauri 2 + React 19 + TS strict + Tailwind v4 + shadcn-ready components.json + base deps. No behavior change yet.

## Inputs
- Existing `office.py` token catalog (cyan/gold/emerald palette, Inter/Space Grotesk/JetBrains Mono, pulse-cyan/scanline/float-desk animations).
- `.agents/skills/tailwind-v4-shadcn/templates/*` for canonical config patterns.

## Steps
1. `mkdir desktop/{src/{components/{ui,theme},lib,features/dashboard,api,streams,stores,three,types,routes,hooks},src-tauri/{src,capabilities,icons},public}`.
2. Write `package.json`, `vite.config.ts`, `tsconfig.{json,app,node}.json`, `index.html`, `components.json`, `.gitignore`.
3. Install deps with `pnpm add` (let pnpm resolve latest):
   - runtime: react 19, @tanstack/react-query{,-devtools,-virtual}, zustand, rxjs, react-hook-form, @hookform/resolvers, zod, react-resizable-panels, react-markdown+remark-gfm, three+@react-three/{fiber,drei,postprocessing}, clsx+tailwind-merge+class-variance-authority+lucide-react, @tauri-apps/api+plugin-shell+plugin-dialog+plugin-fs, @radix-ui/react-{dialog,dropdown-menu,label,scroll-area,select,separator,slot,tabs,tooltip}.
   - dev: typescript, @types/{node,react,react-dom,three}, vite, @vitejs/plugin-react, tailwindcss, @tailwindcss/vite, vitest, @tauri-apps/cli.
4. Author `src/index.css` with `@theme inline`, ported tokens, keyframes.
5. Author `src/main.tsx`, `src/app.tsx` (placeholder shell wired to `invoke('get_sidecar_port')`).
6. Author Tauri shell: `src-tauri/Cargo.toml`, `build.rs`, `src/{main,lib,sidecar}.rs`, `tauri.conf.json`, `capabilities/default.json`.
7. Generate icon set with `pnpm tauri icon` from a Python-stdlib-generated 1024px source PNG.

## Acceptance
- [x] `pnpm exec tsc -b` clean.
- [x] `pnpm exec vite build` clean.
- [x] `cargo check` clean from `desktop/src-tauri`.
- [x] All directories exist; placeholder UI renders header + 3-col grid + footer.

## Verification
- `pnpm exec tsc -b` (no output = success).
- `pnpm exec vite build` → bundle written to `dist/`.
- `cd desktop/src-tauri && cargo check` → "Finished `dev` profile".

## Status notes
- Done 2026-05-08. TS 6.0.3, Vite 8, Tailwind 4.2, Tauri 2.11. baseUrl removed (deprecated in TS 6) — `paths` works without it.
- Two Cargo errors fixed during Phase 0: `tokio` needed `net` feature; `on_window_event` borrow needed an inner scope before mutex `take()`.
