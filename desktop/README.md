# Agent Control Desktop

Tauri desktop shell for the Agent Control migration.

## Requirements

- Node.js 20+
- `pnpm`
- Rust toolchain with `cargo`
- macOS, Windows, or Linux desktop prerequisites for Tauri

## Install

From the repository root:

```bash
cd desktop
pnpm install
```

## Development

Start the desktop shell:

```bash
cd desktop
pnpm tauri dev
```

The frontend resolves the embedded Python sidecar through the Tauri command `get_sidecar_port`, then talks to the shared HTTP API on `127.0.0.1`.

### Sidecar lifecycle

- The Rust backend launches the embedded Python sidecar.
- The frontend caches the sidecar base URL once it resolves the port.
- API requests, queries, and folder browsing all go through that shared base URL.
- When the desktop shell is not available, the legacy `office.py` browser server remains runnable as a fallback.

## Verification

Run the frontend checks:

```bash
cd desktop
pnpm exec tsc -b
pnpm test
pnpm exec vite build
```

Run the full desktop build and Rust check:

```bash
cd desktop
cargo check --manifest-path src-tauri/Cargo.toml
pnpm tauri build
```

## E2E

The Playwright harness opens the shell in a browser-backed test mode and stubs API responses for modal and folder-picker flows:

```bash
cd desktop
pnpm test:e2e
```

## Troubleshooting

- Blank screen on startup: confirm `pnpm tauri dev` is running and the Vite port is free.
- API failures: verify the sidecar process started and `get_sidecar_port` resolves to a live HTTP server.
- Folder picker errors: check `api/fs/dirs` responses and the selected working directory path.
- Rust build failures: run `cargo check` inside `desktop/` to isolate backend compile errors.
- Capability or plugin failures: inspect `src-tauri/capabilities/default.json` and the plugin registration in `src-tauri/src/lib.rs`.
