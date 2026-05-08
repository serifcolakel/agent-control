# Task-20: Compile + Typecheck + Build Verification

## Amaç

Tüm migration sonrası projenin derleme, tip kontrol ve build süreçlerini doğrulamak. office.py → Tauri geçişinin tamamlandığını end-to-end doğrulamak.

## Kapsam

- Python compile check: `python3 -m compileall office.py runner.py engine`
- TypeScript typecheck: `pnpm tsc --noEmit`
- Rust cargo check: `cd desktop && cargo check`
- Vite production build: `pnpm build`
- Tauri dev server start test

## Referans

- `AGENTS.md` (Development Workflow)
- `desktop/package.json` (scripts)
- `desktop/src-tauri/Cargo.toml`
- Tauri tauri-v2 skill (build)

## Yapılacaklar

- [ ] Python compileall (office.py, runner.py, engine/)
- [ ] TypeScript: tsc --noEmit → 0 errors
- [ ] Rust: cargo check → 0 errors
- [ ] Vite: pnpm build → dist/ oluşur
- [ ] Tauri: pnpm tauri dev → window açılır
- [ ] Migration checklist: office.py iframe remove confirmed

## Kabul Kriterleri

- Python derleme hatasız tamamlanır
- TypeScript tip hatası yok
- Rust derleme hatasız tamamlanır
- Vite build başarılı
- Tauri dev window açılır ve dashboard görünür

## Önerilen Skilller

`tauri-v2`, `vitest-testing`
