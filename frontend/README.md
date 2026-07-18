# Agent Control — Frontend

**Cross-platform dashboard for the Agent Control orchestration engine.** Monitor, configure, and control AI coding agents from web, iOS, and Android — with real-time streaming, 3D agent cards, prompt engineering tools, and full agent lifecycle management.

[![Expo SDK](https://img.shields.io/badge/expo-57-000020.svg)](https://expo.dev/)
[![React](https://img.shields.io/badge/react-19.2-61DAFB.svg)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/typescript-6.0-3178C6.svg)](https://www.typescriptlang.org/)

<!-- SCREENSHOT: Full dashboard on desktop — 3D desk grid, sidebars, event log (1920x1080) -->

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Framework** | Expo SDK 57 + React Native 0.86 |
| **Routing** | expo-router (file-based) |
| **Server State** | TanStack Query v5 (polling + cache) |
| **Client State** | Zustand v5 (stores for agents, UI) |
| **Real-Time** | Server-Sent Events (SSE) streaming from Go backend |
| **Animations** | react-native-reanimated 4.5 |
| **Gestures** | react-native-gesture-handler |
| **Storage** | react-native-mmkv (persistent key-value) |
| **Icons** | Lucide (via @react-native-vector-icons) |
| **Audio** | expo-audio (sound effects on agent events) |
| **Widgets** | expo-widgets (iOS home screen) |
| **Styling** | Custom theme system with Expo Glass Effect |
| **Lint/Format** | Biome 2.5 |
| **TypeScript** | Strict mode, v6.0 |

---

## Quick Start

```bash
cd frontend

# Install dependencies
bun install

# Start web dashboard (opens http://localhost:8081)
bun run web

# Start Expo dev client (with cache clear)
bun run dev

# iOS simulator
bun run ios

# Android emulator
bun run android
```

The frontend expects the Go API server running on `http://localhost:8080`. Start it first:

```bash
cd ../core && go run ./cmd/api --port 8080
```

---

## Architecture

```
frontend/src/
├── app/                          # Expo Router entry points
│   ├── _layout.tsx               # Root layout: QueryClient + SafeArea + ModalRenderer
│   ├── +html.tsx                 # Web HTML shell (terminal-style)
│   └── index.tsx                 # Single-page dashboard (the entire app)
├── components/
│   ├── modals/                   # 22 modal screens (each a feature module)
│   │   ├── ModalRenderer.tsx     # Modal routing engine
│   │   ├── ControlPlaneModal.tsx # Full agent CRUD (1316+ lines)
│   │   ├── AgentDossier.tsx      # Agent deep-dive: runs, logs, actions (1156+ lines)
│   │   ├── PromptEditorModal.tsx # Multi-pane prompt editor + AI improvement
│   │   ├── SettingsModal.tsx     # Settings, secrets, CLI tools, runtime inspector
│   │   ├── HooksModal.tsx        # Lifecycle hook CRUD
│   │   ├── GitProjectsModal.tsx  # Git clone/sync/browse
│   │   ├── CliToolsModal.tsx     # CLI tool install status + one-click install
│   │   ├── CliDocsHelpModal.tsx  # Built-in CLI documentation reference
│   │   ├── AnalyticsModal.tsx    # Run stats, tokens, cost estimation
│   │   ├── PipelinesModal.tsx    # Multi-agent pipeline workflows
│   │   ├── TaskPreviewModal.tsx  # Local + GitHub task preview
│   │   ├── LogsModal.tsx         # Per-agent live log stream (SSE)
│   │   ├── ProviderTestModal.tsx # Provider smoke test
│   │   ├── DirBrowserModal.tsx   # Server-side directory browser
│   │   └── ...                   # 7 more modal types
│   ├── panels/                   # Side panel components
│   │   ├── LeftPanelModal.tsx    # Left sidebar in modal form (mobile)
│   │   └── RightPanelModal.tsx   # Right sidebar in modal form (mobile)
│   ├── desks/                    # Agent visualization
│   │   └── DeskGrid.tsx          # 3D terminal-style agent card grid
│   ├── cards/
│   │   └── AgentCard.tsx         # Individual agent card with status glow
│   ├── layout/
│   │   └── Header.tsx            # App header: nav, language toggle, actions
│   └── shared/                   # Reusable UI primitives
│       ├── Modal.tsx             # Modal shell (medium/large/xlarge)
│       ├── QueryState.tsx        # Loading/error/empty state wrapper
│       ├── InfoBanner.tsx        # Contextual info for modals
│       └── InfoTip.tsx           # Hover tooltip for form labels
├── stores/                       # Zustand state management
│   ├── agentStore.ts             # Agent configs + real-time states
│   └── uiStore.ts                # Modal stack, sidebar, UI state
├── services/                     # Backend communication
│   ├── api.ts                    # Complete REST client (50+ endpoints)
│   └── sse.ts                    # SSE client with auto-reconnect
├── hooks/
│   └── useQueries.ts             # TanStack Query wrappers with polling
├── i18n/
│   ├── index.ts                  # t() lookup function
│   └── locales/                  # en.json + tr.json (600+ keys)
├── constants/
│   └── theme.ts                  # Color palette, fonts, spacing
└── types.ts                      # All TypeScript interfaces + ModalType enum
```

---

## Data Flow

```
┌─────────────┐     REST (polling)     ┌──────────────┐
│  TanStack    │◀────────────────────▶│  Go API       │
│  Query       │    GET /api/agents,    │  Server       │
│  (5s-15s)    │    /api/settings, ...  │  :8080        │
└──────┬───────┘                       └──────┬────────┘
       │ syncs to                             │
       ▼                                      │
┌─────────────┐     SSE (real-time)    ┌──────▼────────┐
│  Zustand    │◀──────────────────────│  /api/stream   │
│  Stores     │    agent state push    │  /api/agents/  │
│             │    + log stream        │  :id/logstream │
└──────┬───────┘                       └───────────────┘
       │
       ▼
┌─────────────┐
│  React      │
│  Components │    Dashboard renders agent cards,
│             │    event logs, and status indicators
└─────────────┘
```

**Two data paths:**
1. **REST polling** (TanStack Query) — agent configs, settings, CLI status, analytics (every 5-15s)
2. **SSE streaming** (Zustand + custom SSE client) — agent states, task events, log lines (real-time push)

This hybrid approach gives you instant updates for critical state changes while keeping config data efficiently cached.

---

## Features In Detail

### Dashboard (Single-Page App)

<!-- SCREENSHOT: Full dashboard — left sidebar, desk grid, right sidebar, event log, footer (1920x1080) -->

The entire app is one screen with four zones:

| Zone | Content | Responsive |
|---|---|---|
| **Left Sidebar** | System monitor (CPU/RAM), agent processes, native services, CLI tools, sessions, git status | Collapses on mobile |
| **Center (Desk Grid)** | 3D agent cards with real-time status glow, approval cards, UTC clock | Full width on mobile |
| **Right Sidebar** | Agent status cards (health, threat, tasks, lock), agent detail views | Collapses on mobile |
| **Event Log** | Unified log viewer with type filters (pre/post/sub/agent) and search | Resizable height |
| **Footer** | Health status, active/working/blocked counts, threat level, UTC time | Sticky bottom |

### 22 Modal Screens

Every feature is a modal — the app uses a **stacked modal system** (`uiStore.modalStack`) that preserves navigation context:

| Modal | What It Does |
|---|---|
| **Agent Dossier** | Deep-dive into one agent: run history table, live logs, task queue, action buttons (start/stop/restart/install/uninstall/run-once), quick links to edit/prompt/preview |
| **Control Plane** | Full agent CRUD: provider, CLI tool, model, timeout, launchd mode, cron, working dir, git sync, skills, instruction, docs |
| **Prompt Editor** | Multi-pane: agent list → editor → suggestions pool. Variable preview, AI improvement via OpenRouter, template library |
| **Settings** | Server URL, secret key, runtime env vars (key-value editor), secrets (masked), CLI tool config, runtime inspector |
| **Secrets** | Dedicated masked secrets editor with reveal/hide |
| **Prompts** | Browse all system prompts across agents |
| **Hooks** | Pre/post/error/watch lifecycle hooks: command + webhook types, per-agent filtering, enable/disable |
| **Git Projects** | Clone repos, browse via GitHub OAuth, set branch/target dir, sync and delete |
| **CLI Tools** | Install status dashboard, one-click install, model discovery |
| **CLI Docs** | Built-in reference: command templates, flags, examples for each CLI tool |
| **Analytics** | Total runs, estimated cost, token consumption, status distribution, runs per agent |
| **Pipelines** | Multi-step pipeline definitions, trigger runs with custom title/description |
| **Task Preview** | Browse local task buckets (todo/in-progress/done/blocked) or GitHub Issues with labels |
| **Logs** | Per-agent live log stream (SSE) with severity filters (All/Info/Warn/Error) |
| **Provider Test** | Smoke-test provider config: exit code, elapsed time, stdout/stderr |
| **Dir Browser** | Navigate server filesystem for working dir, task source, git target selection |
| **Runtime Inspector** | Per-agent SQLite DB health: table row counts, events, lock status |
| **Left/Right Panel** | Sidebar content in modal form for mobile |

<!-- SCREENSHOT: Agent Dossier panel — run history table + action buttons (1200x800) -->
<!-- SCREENSHOT: Prompt Editor — agent list + editor pane + suggestions pool (1200x800) -->
<!-- SCREENSHOT: Git Projects modal — clone form + registered projects list (1000x600) -->

### Real-Time Features

**SSE Streaming** — The dashboard connects to two SSE endpoints:

1. **`/api/stream`** → Agent state changes. Agent status, working/blocked transitions, cycle events. State updates trigger:
   - Card glow color changes (green = optimal, yellow = busy, red = degraded)
   - Footer counter updates
   - Sound effects (task start/completion/status)

2. **`/api/agents/:id/logstream`** → Per-agent log lines. Show in the Logs modal with severity-level filtering.

**Sound Effects** — Audio feedback on agent events for at-a-glance awareness:
- Task started → notification chime
- Task completed → success tone
- Status change → alert sound

### Cross-Platform

| Platform | How | Notes |
|---|---|---|
| **Web** | `bun run web` | Full dashboard in browser |
| **iOS** | `bun run ios` | Native Expo app with widgets |
| **Android** | `bun run android` | Native Expo app |
| **iOS Widget** | expo-widgets | Home screen agent count widget |

<!-- SCREENSHOT: iOS home screen with agent count widget -->
<!-- SCREENSHOT: Mobile dashboard with collapsed sidebar -->

### Internationalization

Full bilingual support with 600+ translated keys:

| Language | Coverage | Toggle |
|---|---|---|
| **English** | 100% | Default |
| **Turkish** | 100% | 🇹🇷 button in header |

The `t()` function uses dot-notation key lookup with parameter interpolation:

```typescript
import { t } from "@/i18n";
t("rightPanel.activeCount", { count: 5 }); // → "5 active" / "5 aktif"
```

---

## Available Scripts

| Script | Command | Purpose |
|---|---|---|
| `dev` | `expo start -c` | Start dev client (cache cleared) |
| `web` | `expo start --web` | Start web dashboard |
| `ios` | `expo run:ios` | Run on iOS simulator |
| `android` | `expo run:android` | Run on Android emulator |
| `build:web` | `expo export --platform web` | Export static web build → `dist/` |
| `check` | `biome check` | Format + lint check |
| `lint` | `biome lint` | Lint only |
| `format` | `biome format --write` | Auto-format |

---

## Configuration

### API Connection

The dashboard connects to the Go backend via `API_URL` (defaults to `http://localhost:8080`).

### Theme

All colors, fonts, and spacing live in `src/constants/theme.ts`. The theme is cyber-terminal inspired:

- **Background**: Deep charcoal (#1a1a2e, #16213e)
- **Accent**: Cyan glow (#0ff, #00d4ff)
- **Text**: Monospace font family, muted secondary colors
- **Cards**: Glass morphism with Expo Glass Effect

### Adding a New Modal

1. Create your component in `src/components/modals/YourModal.tsx`
2. Add a type to `ModalType` in `src/types.ts`
3. Add a case in `ModalRenderer.tsx`:

```tsx
case ModalType.YourModal:
  return <YourModal />;
```

4. Open it from anywhere:

```tsx
import { useUIStore } from "@/stores/uiStore";
const openModal = useUIStore((s) => s.openModal);
openModal(ModalType.YourModal, { title: "Your Modal" });
```

---

## Dependencies

| Category | Package | Why |
|---|---|---|
| **Framework** | `expo@~57.0.2` | Cross-platform React Native |
| **Routing** | `expo-router@~57.0.3` | File-based navigation |
| **Server State** | `@tanstack/react-query@^5.101.2` | Cached API polling |
| **Client State** | `zustand@^5.0.14` | Lightweight stores |
| **Animations** | `react-native-reanimated@4.5.0` | Smooth 60fps transitions |
| **Gestures** | `react-native-gesture-handler@~2.32.0` | Swipe, pan, pinch |
| **Storage** | `react-native-mmkv@^4.3.2` | Fast key-value persistence |
| **Icons** | `@react-native-vector-icons/lucide@^13.1.2` | Clean icon set |
| **Audio** | `expo-audio@^57.0.0` | Sound effect playback |
| **Widgets** | `expo-widgets@~57.0.2` | iOS home screen widgets |
| **UI** | `expo-glass-effect@~57.0.0` | Card glass morphism |
| **Lint** | `@biomejs/biome@^2.5.2` | Fast formatting + linting |

---

## Contributing

1. Read the [main README](../README.md) for overall project context
2. Follow the TypeScript strict conventions in `src/types.ts`
3. Add i18n keys to both `src/i18n/locales/en.json` and `tr.json`
4. Run `bun run check` before committing
5. Mobile changes: test on both iOS and Android simulators

---

Built with ❤️ using Expo, React Native, and a lot of cyan glow.
