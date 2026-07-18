# Repository Guidelines

## Project Structure & Module Organization

This repository contains a Go core runtime and an Expo/React Native frontend.

- `core/` contains all backend code, runtime data, and build tooling.
- `core/cmd/runner` builds the agent runner binary.
- `core/cmd/api` builds the HTTP API server.
- `core/internal/` contains packages such as `config`, `controlplane`, `orchestrator`, `provider`, `tracker`, `cron`, and `servicemanager`.
- `core/data/` stores SQLite runtime data and CLI tool configuration.
- `frontend/src/` contains the Expo app, components, stores, services, hooks, constants, and types.
- `frontend/src/app/` contains Expo Router entry points.

## Build, Test, and Development Commands

Run backend commands from `core/`:

- `make build` builds runner and API binaries for macOS, Linux, and Windows.
- `make test` runs `go test -v ./...`.
- `make vet` runs `go vet ./...`.
- `make clean` removes generated binaries under `core/bin/`.

Run frontend commands from `frontend/`:

- `bun install` installs dependencies.
- `bun run dev` starts Expo with a cleared cache.
- `bun run web` starts the web target.
- `bun run check` runs Biome checks.
- `bun run lint` runs Biome linting.
- `bun run build:web` exports a static web build to `frontend/dist`.

## Coding Style & Naming Conventions

Go code should follow `gofmt`. Package names should be short lowercase nouns. Keep boundaries focused: orchestration belongs in `orchestrator`, CLI execution in `provider`, and API routing in `cmd/api`.

Frontend code is TypeScript with React Native components. Use PascalCase for components and camelCase for functions and variables. Colocate component styles unless a value belongs in `constants/`. Use Biome for linting and formatting.

## Testing Guidelines

Backend tests should use Go’s standard testing package and `*_test.go` naming. Prefer table-driven tests for parsers, config, and scheduler logic. Run `make test` before submitting backend changes.

No frontend test framework is currently configured. Run `bun run check` and manually verify the affected Expo target.

## Commit & Pull Request Guidelines

Recent history uses conventional-style prefixes such as `feat(core|frontend|docs|assets):`, `fix(core|frontend|docs|assets):`, `refactor(core|frontend|docs|assets):`, and `chore(core|frontend|docs|assets):`. Keep commits focused and use an imperative summary, for example `feat(core): add CLI model discovery`.

Pull requests should include a concise description, testing notes, linked issue when applicable, and screenshots for UI changes. Mention platform-specific behavior for macOS, Linux, Windows, web, iOS, or Android.

## Security & Configuration Tips

Do not commit local SQLite data, secrets, API keys, or generated binaries. CLI tools may rely on host-level login state, so document setup assumptions when changing provider behavior.
