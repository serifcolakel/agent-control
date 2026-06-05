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

The frontend talks directly to Rust Tauri commands (`invoke`) for control-plane, runtime, and system APIs.

### Runtime lifecycle

- Agent actions (`start`, `stop`, `restart`, `install`, `uninstall`, `run_once`) are handled in Rust.
- `run_once` executes the Rust task pipeline (task client + tracker + provider + memory store).
- launchd service mode runs the desktop binary with:
  - `--agent-service <agent_id>`
  - `--agent-service=<agent_id>`
  - optional `--once` for one-cycle execution
  - `--once` returns non-zero exit code when the cycle fails
- In daemon mode, service interval is reloaded from agent config on each loop:
  - `launchd.start_interval` (first priority)
  - `start_interval_seconds` (fallback)
  - default `10s`
- Service logs include interval value and source when it changes.
- Service root discovery supports `AGENT_CTRL_ROOT` and executable/cwd ancestor scanning.
- Optional explicit root override:
  - `AGENT_CTRL_ROOT=/absolute/path/to/agent-ctrl`
  - useful when launchd/system environment has an unexpected working directory

### Python compatibility boundary

- Desktop command handling and service lifecycle are Rust-first.
- Legacy Python flows (`office.py`, `runner.py`, `engine/`) remain supported for compatibility and fallback.
- Desktop migration changes should not modify Python runtime behavior unless explicitly scoped for Python.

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
- API failures: verify Tauri command wiring in `src-tauri/src/lib.rs` and frontend `invoke` call names.
- Folder picker errors: check `api/fs/dirs` responses and the selected working directory path.
- Rust build failures: run `cargo check` inside `desktop/` to isolate backend compile errors.
- Capability or plugin failures: inspect `src-tauri/capabilities/default.json` and the plugin registration in `src-tauri/src/lib.rs`.
