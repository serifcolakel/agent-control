# Phase 7 — Cross-platform polish + bundling

## Goal
Ship installers for macOS, Windows, Linux with the Python sidecar bundled. Replace launchd-only copy with platform-aware labels.

## Steps
1. Audit UI strings; replace "Native Services (launchd)" with "Background Services" plus per-OS adapter (launchd / Windows Service / systemd-user).
2. Tauri build profiles in `tauri.conf.json` — set up `bundle.macOS.minimumSystemVersion`, `bundle.windows.wix`, `bundle.linux.deb`/`appimage`.
3. Sidecar bundling:
   - Vendor `python-build-standalone` for each target.
   - Pack `office.py` + `engine/` into a zipapp `office.pyz`.
   - Reference both via Tauri `externalBin` in `tauri.conf.json`; spawn through `@tauri-apps/plugin-shell` `Command.sidecar(...)` in release.
4. Code signing: `tauri.conf.json` bundle signing identities (mac `signingIdentity`, win `wix.certificateThumbprint`).
5. (Optional) Tauri updater endpoint config; defer until distribution channel decided.

## Acceptance
- [ ] `pnpm tauri build` succeeds on macOS host and Windows VM.
- [ ] On a clean machine without system Python, the bundled app boots and the sidecar starts using the embedded interpreter.
- [ ] Background Services widget shows the correct adapter for the host OS.

## Verification
- Smoke run on macOS Sonoma + Windows 11 + Ubuntu 22.04 (manual).
