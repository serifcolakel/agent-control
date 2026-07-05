# Agent Control: Python → Go Geçiş Planı

> Tüm Go kodu `core/` dizini altında yaşayacak. Mevcut Python dosyaları (`engine/`, `runner.py`, `office.py`) geçiş tamamlanana kadar dokunulmaz.

## Dizin Yapısı

```
agent-control/
├── core/                          # ← TÜM GO KODU BURADA
│   ├── go.mod
│   ├── go.sum
│   ├── cmd/
│   │   ├── runner/                # runner.py karşılığı
│   │   │   └── main.go
│   │   └── office/                # office.py karşılığı
│   │       └── main.go
│   ├── internal/
│   │   ├── models/                # engine/models.py
│   │   │   └── models.go
│   │   ├── config/                # engine/config.py
│   │   │   └── config.go
│   │   ├── controlplane/          # engine/control_plane.py
│   │   │   └── controlplane.go
│   │   ├── memory/                # engine/memory.py
│   │   │   └── memory.go
│   │   ├── orchestrator/          # engine/orchestrator.py
│   │   │   └── orchestrator.go
│   │   ├── hooks/                 # engine/hooks.py
│   │   │   └── hooks.go
│   │   ├── strategies/            # engine/strategies.py
│   │   │   └── strategies.go
│   │   ├── provider/              # engine/provider_*.py
│   │   │   ├── base.go
│   │   │   ├── cli.go
│   │   │   ├── claude.go
│   │   │   ├── noop.go
│   │   │   └── install.go
│   │   ├── tracker/               # engine/tracker_*.py
│   │   │   ├── base.go
│   │   │   ├── local.go
│   │   │   └── github.go
│   │   ├── gitutils/              # engine/git_utils.py
│   │   │   └── gitutils.go
│   │   ├── lockfile/              # engine/lockfile.py
│   │   │   └── lockfile.go
│   │   ├── session/               # engine/session.py
│   │   │   └── session.go
│   │   ├── cron/                  # engine/cron.py
│   │   │   └── cron.go
│   │   ├── notifications/         # engine/notifications.py
│   │   │   └── notifications.go
│   │   ├── sysinfo/               # engine/sysinfo.py
│   │   │   └── sysinfo.go
│   │   ├── servicemanager/        # engine/plist.py + launchd.py
│   │   │   ├── plist.go
│   │   │   └── launchd.go
│   │   ├── office/                # engine/office_engine.py + office_registry.py
│   │   │   ├── engine.go
│   │   │   └── registry.go
│   │   ├── agentmanager/          # engine/agent_manager.py
│   │   │   └── manager.go
│   │   ├── legacyimport/          # engine/legacy_import.py
│   │   │   └── import.go
│   │   └── routes/                # engine/routes.py
│   │       └── routes.go
│   └── Makefile                   # Cross-platform build
├── engine/                        # Mevcut Python (dokunulmaz)
├── runner.py                      # Mevcut Python (dokunulmaz)
├── office.py                      # Mevcut Python (dokunulmaz)
├── templates/                     # office.html (Go embed ile gömülecek)
└── data/                          # SQLite DB'ler + runtime verisi
```

---

## Python → Go Dosya Eşleme Tablosu

| Python Kaynak | Go Karşılığı | LOC (tahmini) |
|---|---|---|
| `engine/models.py` (78 LOC) | `core/internal/models/models.go` | ~100 |
| `engine/config.py` (275 LOC) | `core/internal/config/config.go` | ~300 |
| `engine/control_plane.py` (871 LOC) | `core/internal/controlplane/controlplane.go` | ~900 |
| `engine/memory.py` (294 LOC) | `core/internal/memory/memory.go` | ~300 |
| `engine/orchestrator.py` (370 LOC) | `core/internal/orchestrator/orchestrator.go` | ~400 |
| `engine/hooks.py` (223 LOC) | `core/internal/hooks/hooks.go` | ~250 |
| `engine/strategies.py` (111 LOC) | `core/internal/strategies/strategies.go` | ~130 |
| `engine/provider_base.py` (35 LOC) | `core/internal/provider/base.go` | ~50 |
| `engine/provider_cli.py` (313 LOC) | `core/internal/provider/cli.go` | ~350 |
| `engine/provider_claude.py` (184 LOC) | `core/internal/provider/claude.go` | ~200 |
| `engine/provider_noop.py` (14 LOC) | `core/internal/provider/noop.go` | ~20 |
| `engine/provider_install.py` (259 LOC) | `core/internal/provider/install.go` | ~280 |
| `engine/tracker_base.py` (38 LOC) | `core/internal/tracker/base.go` | ~50 |
| `engine/tracker_local.py` (122 LOC) | `core/internal/tracker/local.go` | ~140 |
| `engine/tracker_github.py` (143 LOC) | `core/internal/tracker/github.go` | ~160 |
| `engine/git_utils.py` (105 LOC) | `core/internal/gitutils/gitutils.go` | ~120 |
| `engine/lockfile.py` (31 LOC) | `core/internal/lockfile/lockfile.go` | ~40 |
| `engine/session.py` (161 LOC) | `core/internal/session/session.go` | ~180 |
| `engine/cron.py` (109 LOC) | `core/internal/cron/cron.go` | ~120 |
| `engine/notifications.py` (70 LOC) | `core/internal/notifications/notifications.go` | ~80 |
| `engine/sysinfo.py` (221 LOC) | `core/internal/sysinfo/sysinfo.go` | ~250 |
| `engine/plist.py` (356 LOC) | `core/internal/servicemanager/plist.go` | ~380 |
| `engine/launchd.py` (97 LOC) | `core/internal/servicemanager/launchd.go` | ~110 |
| `engine/office_engine.py` (168 LOC) | `core/internal/office/engine.go` | ~180 |
| `engine/office_registry.py` (25 LOC) | `core/internal/office/registry.go` | ~30 |
| `engine/agent_manager.py` (335 LOC) | `core/internal/agentmanager/manager.go` | ~360 |
| `engine/legacy_import.py` (130 LOC) | `core/internal/legacyimport/import.go` | ~150 |
| `engine/routes.py` (1360 LOC) | `core/internal/routes/routes.go` | ~1400 |
| `runner.py` (597 LOC) | `core/cmd/runner/main.go` | ~350 |
| `office.py` (270 LOC) | `core/cmd/office/main.go` | ~200 |

**Toplam: ~6,300 Python LOC → ~6,680 Go LOC**

---

## Fazlar ve İş Sırası

### [x] Faz 1: Temel Altyapı
```
core/go.mod                        → Go modül tanımı + modernc.org/sqlite
core/internal/models/models.go     → Task, ProviderResult, MemoryContext struct'ları
core/internal/config/config.go     → AgentConfig, LoadAgentConfig, LoadRegistry
```

### [x] Faz 2: Veri Katmanı
```
core/internal/memory/memory.go     → AgentMemory, runs/handoffs/cooldowns/events tabloları
core/internal/controlplane/controlplane.go → Agent CRUD, settings, secrets, hooks
```

### [x] Faz 3: Provider + Tracker
```
core/internal/provider/base.go     → ProviderAdapter interface
core/internal/provider/cli.go      → CliProvider (subprocess, process group kill)
core/internal/provider/claude.go   → ClaudeProvider
core/internal/provider/noop.go     → NoopProvider
core/internal/provider/install.go  → CLI tool detect/install
core/internal/tracker/base.go      → TrackerAdapter interface, NoopTracker
core/internal/tracker/local.go     → LocalTracker (dosya bazlı todo/done)
core/internal/tracker/github.go    → GitHubTracker (Issues API)
```

### [x] Faz 4: İş Mantığı
```
core/internal/orchestrator/orchestrator.go → ProcessCycle, RunOnce, handleTask
core/internal/strategies/strategies.go     → PromptManager, build_prompt
core/internal/hooks/hooks.go               → Shell command + webhook hooks
```

### [x] Faz 5: Yardımcı Modüller
```
core/internal/gitutils/gitutils.go             → Git branch/commit/push/clone
core/internal/lockfile/lockfile.go             → Atomik lock file
core/internal/session/session.go               → JSON bazlı session state
core/internal/cron/cron.go                     → Cron parser + next_run
core/internal/notifications/notifications.go   → Telegram HTTP API
core/internal/sysinfo/sysinfo.go               → launchd/systemd/schtasks sorgu
core/internal/servicemanager/plist.go           → plist/systemd unit/schtasks XML üretimi
core/internal/servicemanager/launchd.go         → bootstrap/bootout lifecycle
```

### [x] Faz 6: Entry Points + HTTP Server
```
core/cmd/runner/main.go                    → CLI runner (--agent, --once, --validate)
core/cmd/office/main.go                    → HTTP server (net/http, embed)
core/internal/routes/routes.go             → Tüm REST API + SSE + OAuth
core/internal/office/engine.go             → Agent state parse (DB + log)
core/internal/office/registry.go           → Dashboard agent listesi
core/internal/agentmanager/manager.go      → start/stop/restart/install/uninstall
core/internal/legacyimport/import.go       → Eski klasör import
```

### [ ] Faz 7: Build & Doğrulama
```
core/Makefile      → darwin/linux/windows cross-compile hedefleri
go test ./...      → Birim testleri
Build doğrulama    → 3 platform binary üretimi
DB uyumluluk       → Mevcut agentctrl.db ile çalışma testi
```

---

## Teknik Kararlar

| Konu | Karar | Neden |
|---|---|---|
| SQLite | `modernc.org/sqlite` (pure Go) | CGo yok → cross-compile kolay, tek binary |
| HTTP | `net/http` stdlib | Harici bağımlılık istemiyoruz |
| JSON | `encoding/json` stdlib | Standart, yeterli |
| Template | `html/template` + `embed` | Template'i binary'ye göm |
| Process | `os/exec` stdlib | subprocess.run karşılığı |
| Logging | `log/slog` stdlib | Structured logging (Go 1.21+) |
| **Toplam dış bağımlılık** | **1 adet** | Sadece `modernc.org/sqlite` |

---

## Bağımlılık Grafiği (Modüller arası)

```
models ← (herkes kullanır)
config ← controlplane, orchestrator, agentmanager, office, routes, plist
memory ← orchestrator, routes
controlplane ← routes, agentmanager, office
provider ← orchestrator
tracker ← orchestrator
hooks ← orchestrator
strategies ← orchestrator
gitutils ← orchestrator
lockfile ← runner (cmd)
session ← runner (cmd), agentmanager
cron ← controlplane, servicemanager
notifications ← agentmanager, routes
sysinfo ← routes, agentmanager
servicemanager ← agentmanager
office ← agentmanager, routes
agentmanager ← routes
routes ← cmd/office
```
