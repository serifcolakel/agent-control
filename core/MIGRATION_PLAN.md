# Agent Control: Python → Go Migration Complete ✅

> **Tüm Python kodu kaldırıldı.** Proje tamamen Go ile çalışıyor.

## Dizin Yapısı (Güncel)

```
agent-control/
├── agent-ctrl                     # CLI runner binary
├── agent-api                      # HTTP API server binary
├── core/                          # TÜM GO KODU + runtime verisi
│   ├── go.mod / go.sum
│   ├── Makefile
│   ├── MIGRATION_PLAN.md
│   ├── cmd/
│   │   ├── runner/main.go         # CLI runner (--agent, --list, --once)
│   │   └── api/main.go + router.go  # HTTP API server
│   ├── internal/
│   │   ├── models/                # Task, ProviderResult, Event, Hook, ...
│   │   ├── config/                # AgentConfig, LoadRegistry (SQLite)
│   │   ├── controlplane/          # Agent CRUD, hooks, settings, secrets
│   │   ├── memory/                # SQLite-backed agent memory
│   │   ├── orchestrator/          # RunCycle, RunDiscovery
│   │   ├── hooks/                 # Command + webhook hooks
│   │   ├── strategies/            # PromptManager, BuildPrompt
│   │   ├── provider/              # ProviderAdapter (CLI, Claude, Noop, Install)
│   │   ├── tracker/               # TrackerAdapter (Local, GitHub, Noop)
│   │   ├── gitutils/              # Git branch/commit/push/clone
│   │   ├── lockfile/              # Atomic file lock
│   │   ├── session/               # JSON session state
│   │   ├── cron/                  # 5-field cron parser
│   │   ├── notifications/         # Telegram Bot API
│   │   ├── sysinfo/               # launchd/systemd/schtasks monitoring
│   │   ├── servicemanager/        # plist generation + bootstrap/bootout
│   │   ├── office/                # Agent state parsing + dashboard
│   │   ├── agentmanager/          # Agent lifecycle management
│   │   └── legacyimport/          # Legacy folder import
│   └── data/                      # Runtime SQLite DB + agent state
│       ├── agentctrl.db           # Control plane DB (agents, hooks, settings)
│       ├── cli_tools.json
│       └── agents/                # Per-agent state DBs
├── frontend/                      # React Native (Expo) UI
├── templates/                     # Web UI (office.html, .css, .js)
└── assets/                        # Web icons
```

## Binary'ler

| Binary | Kaynak | Çalıştırma |
|---|---|---|
| `agent-ctrl` | `core/cmd/runner` | `./agent-ctrl --agent <id>` |
| `agent-api` | `core/cmd/api` | `./agent-api --port 8080` |

Her iki binary de proje root'undan çalışır. `core/go.mod`'u bularak proje root'unu otomatik algılar.

## Faz Durumu

- [x] Faz 1: Temel Altyapı (go.mod, models, config)
- [x] Faz 2: Veri Katmanı (memory, controlplane)
- [x] Faz 3: Provider + Tracker
- [x] Faz 4: İş Mantığı (orchestrator, strategies, hooks)
- [x] Faz 5: Yardımcı Modüller (git, lockfile, session, cron, notifications, sysinfo, plist, launchd)
- [x] Faz 6: Entry Points + HTTP Server (runner, api, office, agentmanager, legacyimport)
- [x] Faz 7: Build & Doğrulama (Makefile, cross-compile)

## Teknik Kararlar

| Konu | Karar |
|---|---|
| SQLite | `modernc.org/sqlite` (pure Go, CGo yok) |
| HTTP | `net/http` stdlib |
| JSON | `encoding/json` stdlib |
| Process | `os/exec` stdlib |
| Logging | `log/slog` stdlib |
| **Dış bağımlılık** | **Sadece `modernc.org/sqlite`** |

## Frontend API

Tüm endpointler `core/cmd/api/router.go`'da. Frontend `http://localhost:8080`'a bağlanır.
