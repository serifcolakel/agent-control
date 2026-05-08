# Phase 1 — Python sidecar plumbing

## Goal
Tauri shell spawns `office.py` as a child process on a free localhost port, frontend reaches it through `get_sidecar_port`, health probe passes. Existing `office.py` browser/HTTP behavior unchanged when invoked without the new flag.

## Inputs
- `office.py` HTTP entry point + argument parsing.
- `desktop/src-tauri/src/sidecar.rs` (already drafted; expects `{"port":N}` JSON line on stdout).

## Steps
1. **Patch `office.py`**:
   - Add `argparse`-driven CLI flags: `--api-only` (bool), `--port <int>` (default current default; `0` = OS-assigned), `--host` (default `127.0.0.1`).
   - When `--api-only`: skip browser auto-open, suppress noisy banners.
   - When server is bound, emit `print(json.dumps({"port": bound_port, "host": bound_host}), flush=True)` to stdout BEFORE entering serve_forever.
   - Keep existing default behavior intact when no new flag is set.
2. **Verify Rust sidecar contract**: `desktop/src-tauri/src/sidecar.rs` already parses `{"port":N}` and probes `/api/agents`. No code change needed if office.py emits matching JSON.
3. **First-run smoke**: `cd desktop && pnpm tauri dev`. Window opens, header pill turns green ("connected · :NNNNN") within ~3s.
4. **Capabilities sanity**: confirm `capabilities/default.json` permits the calls our placeholder makes; widen as needed for Phase 2 fetches (likely none — `fetch` in webview is allowed by default).

## Acceptance
- [x] `python3 office.py --api-only --port 0` starts, prints a single `{"port":<int>}` JSON line on stdout, serves `/api/agents` 200 OK on that port.
- [x] `python3 office.py` (no flags) still opens the original UI in a browser exactly as before.
- [ ] `pnpm tauri dev` launches a window; status pill reads `connected · :NNNNN` within 5 seconds; clicking the pill area shows no console errors.
- [ ] Closing the window terminates the Python child (verify via `ps aux | grep office.py`).

## Verification
- `python3 -c 'import json,subprocess; p=subprocess.Popen(["python3","office.py","--api-only","--port","0"], stdout=subprocess.PIPE); print(p.stdout.readline()); p.terminate()'`.
- `pnpm tauri dev`, then in DevTools: `await fetch('http://127.0.0.1:'+(await window.__TAURI__.core.invoke('get_sidecar_port'))+'/api/agents')` returns 200.

## Status notes
- `office.py` patched with argparse flags: `--api-only`, `--host`, `--port`.
- `--api-only` now suppresses legacy banner + auto-reload watcher, and emits sidecar handshake JSON once on stdout.
- Verified:
  - `python3 -m compileall office.py`
  - `python3 office.py --api-only --port 0` emits JSON with host+port.
  - `GET /api/agents` returns `200` on emitted port.
  - `python3 office.py` still starts on `127.0.0.1:8080` with legacy ready banner.
- Pending manual desktop verification in `pnpm tauri dev` for UI status pill + child shutdown on window close.
