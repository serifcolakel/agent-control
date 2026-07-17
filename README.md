# Agent Control

**Agent orchestration and management runtime.** Sistem, yapay zeka ajanlarının (Claude Code, Codex, OpenCode, Gemini, Copilot gibi CLI tabanlı AI araçları) yaşam döngüsünü yönetir, görev dağıtımını orchestrate eder ve web/ mobil arayüzler üzerinden yönetim sağlar.

## 🏗 Mimarisi

```
┌─────────────────────────────────────────────────────────────┐
│                    Frontend (Expo / React Native)            │
│  iOS App · Android App · Web UI (expo-router)              │
│  http://localhost:8080 ← API                                │
└───────────────────────────┬─────────────────────────────────┘
                            │ HTTP / JSON
┌───────────────────────────▼─────────────────────────────────┐
│              API Server (agent-api / core/cmd/api)           │
│  Router · ControlPlane · AgentManager · Git · Skills        │
│  Port 8080                                                   │
└───────────────────────────┬─────────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────┐
│              Runner (agent-ctrl / core/cmd/runner)           │
│  Orchestrator · Provider · Tracker · Memory · Hooks · Cron  │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌───────────────┐  │
│  │ Claude   │ │ Codex    │ │ OpenCode │ │ Gemini/Copilot│  │
│  │ Provider │ │ Provider │ │ Provider │ │ Providers     │  │
│  └──────────┘ └──────────┘ └──────────┘ └───────────────┘  │
│              │ Github/Local Tracker · Cron · Hooks          │
└─────────────────────────────────────────────────────────────┘
```

**Kısaca**: Runner (`agent-trl`) ajanları çalıştırır, API Server (`agent-api`) REST API sunar, Frontend mobil/web arayüz sağlar.

## 📁 Proje Yapısı

```
agent-control/
├── core/                          # 🔥 Go backend (tüm kod + runtime verisi)
│   ├── go.mod / go.sum
│   ├── Makefile                   # Build, test, vet, clean
│   ├── cmd/
│   │   ├── runner/main.go         # CLI runner (agent-ctrl binary)
│   │   └── api/main.go + router.go  # HTTP API server (agent-api binary)
│   ├── internal/
│   │   ├── models/                # Task, ProviderResult, Event, Hook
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
│       ├── cli_tools.json         # CLI tool definitions
│       └── agents/                # Per-agent state DBs
├── frontend/                      # 📱 React Native (Expo) UI
│   ├── package.json               # Expo SDK 57 + React 19
│   ├── src/                       # Expo Router app, components, stores
│   └── ...
├── agent-ctrl                     # 🏗 Derlenmiş runner binary
├── agent-api                      # 🏗 Derlenmiş API binary
├── AGENTS.md                      # Repository guidelines
└── README.md                      # Bu dosya
```

## 🚀 Çalıştırma

### 1. Backend (Go)

**Gereksinimler:** Go 1.25+

```bash
cd core

# Build tüm platformlar için
make build

# Sadece macOS (ARM64) build
make build-darwin

# Test
make test

# Lint
make vet

# Temizlik
make clean
```

Build sonrası binary'ler:
| Binary | Çalıştırma | Açıklama |
|---|---|---|
| `agent-ctrl` | `./agent-ctrl --agent <id>` | CLI Runner (ajan çalıştırıcı) |
| `agent-api` | `./agent-api --port 8080` | HTTP API Server |

**API Server'ı başlatma:**
```bash
./agent-api --port 8080
# → Agent Control Office ready addr=0.0.0.0:8080
```

**Runner (tek seferlik):**
```bash
./agent-ctrl --agent my-agent --once
```

**Runner (sürekli döngü):**
```bash
./agent-ctrl --agent my-agent
```

**Kayıtlı ajanları listeleme:**
```bash
./agent-ctrl --list
```

**Runner flags:**
| Flag | Açıklama |
|---|---|
| `--agent <id>` | Ajan ID'si |
| `--once` | Tek cycle çalıştır ve çık |
| `--list` | Tüm ajanları listele |
| `--install` | launchd plist oluştur ve başlat |
| `--uninstall` | Ajanı durdur ve plist kaldır |
| `--discovery` | PO discovery cycle çalıştır |
| `--validate-provider` | Provider smoke test |
| `--provider <type>` | Provider override (cli, claude, noop) |
| `--cli-tool <tool>` | CLI tool override (codex, claude, gemini, opencode, copilot) |

### 2. Frontend (Expo)

**Gereksinimler:** Bun, Node.js

```bash
cd frontend
bun install
bun run web        # Web tarayıcısında aç
bun run dev        # Expo dev (cache temizle)
bun run ios        # iOS simulator
bun run android    # Android emulator
```

Frontend varsayılan olarak `http://localhost:8080` adresindeki API'ye bağlanır.

## 💻 Local Development (Core / Go Backend)

### `go run` ile doğrudan çalıştırma

Binary build etmeden `go run` ile API ve Runner'ı ayağa kaldırabilirsin:

```bash
# API Server - hot-reload yok, her değişiklikte Ctrl+C + yeniden çalıştır
cd core && go run ./cmd/api --port 8080

# Runner - tek seferlik çalıştırma (örneğin "dev" agent ile)
cd core && go run ./cmd/runner --agent dev --once

# Runner - sürekli loop (Ctrl+C ile durur)
cd core && go run ./cmd/runner --agent dev --list   # Kayıtlı ajanları gör
```

### Hot-Reload (Live Reload) ile Geliştirme

Go için en yaygın hot-reload aracı [`air`](https://github.com/air-verse/air)'dir. Her kaydetmede otomatik derleyip restart eder.

```bash
# air kurulumu
go install github.com/air-verse/air@latest

# core/ dizininde bir .air.toml yoksa varsayılan config ile çalıştır:
cd core && air -- --port 8080

# Veya minimal bir .air.toml ile:
cat > core/.air.toml << 'EOF'
root = "."
tmp_dir = "tmp"

[build]
  cmd = "go build -o ./tmp/agent-api ./cmd/api"
  bin = "tmp/agent-api"
  include_ext = ["go", "tpl", "tmpl", "html"]
  exclude_dir = ["tmp", "bin", "data"]
  delay = 200
EOF

cd core && air
```

Alternatif: [`watchexec`](https://github.com/watchexec/watchexec) ile daha basit:

```bash
# brew install watchexec
cd core && watchexec -e go -- go run ./cmd/api --port 8080
```

### Local Ortamda Agent Çalıştırma

**1. Agent'ı SQLite DB'ye kaydet (API ile):**

```bash
curl -s -X POST http://localhost:8080/api/agents \
  -H 'Content-Type: application/json' \
  -d '{
    "id": "dev-agent",
    "role": "Developer Agent",
    "provider": "cli",
    "cli_tool": "opencode",
    "model": "haiku",
    "enabled": true,
    "task_source": {"type": "local", "path": "data/agents/dev-agent/tasks"},
    "runtime": {
      "working_dir": ".",
      "cli_command": "cat \"{prompt_file}\" | opencode run --pure --dangerously-skip-permissions"
    },
    "max_tasks_per_cycle": 1
  }'
```

**2. Agent'ı çalıştır:**

```bash
# API çalışıyorsa → Frontend'den UI üzerinden yönet
# veya direkt Runner ile:
cd core && go run ./cmd/runner --agent dev-agent --once
```

**3. Log'ları kontrol et:**

```bash
# Varsayılan log: core/data/agents/dev-agent/supervisor.log
tail -f core/data/agents/dev-agent/supervisor.log
```

### API'yi curl ile Test Etme

```bash
# Health check
curl http://localhost:8080/api/health

# Agent listesi
curl http://localhost:8080/api/agents

# Sistem bilgisi
curl http://localhost:8080/api/sysinfo

# Settings
curl http://localhost:8080/api/settings

# CLI tool durumu
curl http://localhost:8080/api/cli-install/status
```

### Env Dosyası (.env)

Core, working directory'deki `.env` dosyasını otomatik okur. Local geliştirme için `core/.env` veya proje root'unda `.env` oluşturabilirsin:

```bash
# core/.env
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
LINEAR_API_KEY=
OPENROUTER_API_KEY=
```

### Debugging

- **SQLite DB'yi inceleme:** `core/data/agentctrl.db` kontrol plane veritabanı. SQLite browser veya CLI ile:
  ```bash
  sqlite3 core/data/agentctrl.db
  .tables
  SELECT * FROM agents;
  ```
- **Runner log seviyesi:** Log'lar `log/slog` ile yazılır, varsayılan seviye `INFO`.
- **Panic recovery:** Runner panic durumunda Telegram bildirimi gönderir (token tanımlıysa).

### Yeni Bir Internal Paket Ekleme

```bash
mkdir core/internal/mypackage
cat > core/internal/mypackage/mypackage.go << 'EOF'
package mypackage

func Hello() string {
    return "hello"
}
EOF
```

Sonra `cmd/api/router.go` veya `cmd/runner/main.go`'da import et:

```go
import "github.com/serifcolakel/agent-control/core/internal/mypackage"
```

### Known Local Dev Pitfalls

| Sorun | Çözüm |
|---|---|
| `agentctrl.db` yok | API ilk çalıştığında otomatik oluşur. Yoksa `touch core/data/agentctrl.db` |
| Provider CLI bulunamadı | `core/data/cli_tools.json`'da tanımlı CLI tool'un sistemde kurulu olduğundan emin ol |
| Port 8080 dolu | `--port 8081` ile başka port kullan |
| DB lock / "database is locked" | Aynı anda tek process yazabilir. Runner/API'yi aynı anda çalıştırma |
| go.sum/ dependency hatası | `cd core && go mod tidy` |

## 🔧 Konfigürasyon

### Ortam Değişkenleri

| Değişken | Açıklama |
|---|---|
| `LINEAR_API_KEY` | Linear entegrasyonu için API key |
| `LINEAR_TEAM_NAME` | Linear takım adı |
| `TELEGRAM_BOT_TOKEN` | Telegram bildirim bot token |
| `TELEGRAM_CHAT_ID` | Telegram chat ID |
| `TARGET_REPO_DIR` | Hedef repo dizini |
| `OPENROUTER_API_KEY` | OpenRouter API key (prompt iyileştirme) |
| `OPENAI_API_KEY` | OpenAI API key (fallback) |
| `AGENT_PROMPT_OVERRIDE` | Agent prompt override |
| `AGENT_SKIP_PERMISSIONS` | Permission skip (default: true) |

### CLI Tool Konfigürasyonu

`core/data/cli_tools.json` ile tanımlanır. Varsayılan araçlar: Codex, Claude, Gemini, OpenCode, Copilot.

Her araç için varsayılan komut template'i:
```json
{
  "id": "opencode",
  "name": "OpenCode",
  "default_command": "cat \"{prompt_file}\" | opencode run --pure --dangerously-skip-permissions"
}
```

### Agent Konfigürasyonu (SQLite)

Ajanlar `core/data/agentctrl.db` SQLite veritabanında saklanır. API üzerinden CRUD işlemleri yapılır.

**AgentConfig alanları:** id, role, provider, model, skills, instruction, task_source, runtime, launchd, timeout_seconds, max_tasks_per_cycle, cli_tool, cli_binary_path, git_config, vb.

## 📡 API Endpoints

| Endpoint | Metod | Açıklama |
|---|---|---|
| `/api/health` | GET | Health check + uptime + agent count |
| `/api/version` | GET | Versiyon |
| `/api/sysinfo` | GET | Sistem bilgisi (OS, CPU, RAM, disk) |
| `/api/stream` | GET | SSE stream (agent state'leri) |
| `/api/agents` | GET | Tüm ajanları listele |
| `/api/agents` | POST | Yeni ajan oluştur |
| `/api/agents/:id` | GET | Ajan detayı |
| `/api/agents/:id` | PUT | Ajan güncelle |
| `/api/agents/:id` | DELETE | Ajan sil |
| `/api/agents/:id/states` | GET | Ajan state'leri |
| `/api/agents/:id/prompt` | GET/POST | Agent prompt |
| `/api/agents/:id/tasks` | GET | Ajan task'leri |
| `/api/agents/:id/runs` | GET | Ajan run geçmişi |
| `/api/agents/:id/action` | POST | Ajan aksiyonu (start/stop/install/uninstall) |
| `/api/settings` | GET/POST | Kontrol panel ayarları |
| `/api/secrets` | GET/POST | Secret'lar |
| `/api/hooks` | GET/POST | Hook'lar |
| `/api/hooks/:id` | PUT/DELETE | Hook CRUD |
| `/api/skills` | GET | Skill listesi |
| `/api/cli-tools` | GET/POST | CLI tool konfigürasyonu |
| `/api/cli-install/status` | GET | CLI tool kurulum durumu |
| `/api/cli-install` | POST | CLI tool kur |
| `/api/cli-models` | GET | CLI model listesi |
| `/api/git/projects` | GET/POST/DELETE | Git projeleri |
| `/api/git/clone-sync` | POST | Git clone/sync |
| `/api/prompt/improve` | POST | Prompt iyileştir (OpenRouter) |
| `/api/test/notification` | POST | Test bildirimi (Telegram) |

## 🔄 Agent Cycle (Çalışma Döngüsü)

1. **Lock** → Aynı anda sadece bir cycle çalışır
2. **Pre-Hooks** → Cycle öncesi hook'lar tetiklenir (bloklayabilir)
3. **Pre-flight check** → Provider CLI kullanılabilir mi?
4. **Task Discovery** → GitHub Issues / Local task listesinden task çek
5. **Prompt Building** → Agent instruction + task context ile strateji oluştur
6. **Provider Execution** → CLI agent'ı (Codex, Claude, OpenCode) çalıştır
7. **Result Tracking** → Sonuç SQLite'e kaydedilir + GitHub/Local tracker güncellenir
8. **Post-Hooks** → Cycle sonrası hook'lar tetiklenir
9. **Sleep** → Schedule (interval / cron / daemon) moduna göre bekle

## 🛠 Derleme & Dağıtım

### Cross-Compilation (Makefile ile)

| Komut | Platform |
|---|---|
| `make build-darwin` | macOS ARM64 |
| `make build-linux` | Linux AMD64 |
| `make build-linux-arm` | Linux ARM64 |
| `make build-windows` | Windows AMD64 |
| `make build` | Tüm platformlar |

Binary'ler `core/bin/<platform>/` altına çıkar.

### Frontend Build

```bash
cd frontend
bun run build:web     # Static web export → frontend/dist/
```

## 📦 Bağımlılıklar

### Backend (Go)
- **Sadece 1 dış bağımlılık:** `modernc.org/sqlite` (pure Go SQLite, CGo yok)
- Diğer her şey Go stdlib: `net/http`, `encoding/json`, `database/sql`, `os/exec`, `log/slog`

### Frontend (React Native)
- **Expo SDK 57** + React 19.2
- TanStack Query (server state)
- Zustand (client state)
- React Native Reanimated + Gesture Handler
- expo-router (file-based routing)
- Biome (linting/formatting)

## 🧪 Test

```bash
cd core
make test      # go test -v ./...
make vet       # go vet ./...
```

Testler Go standard `testing` paketi ile yazılır. Table-driven test pattern'ı tercih edilir.

Frontend test framework'ü henüz yapılandırılmamıştır; `bun run check` ile Biome kontrolü yapılır.

## 📝 Commit & PR

Conventional commit prefix'leri: `feat:`, `fix:`, `refactor:`, `chore:`

```bash
feat: add CLI model discovery
fix: resolve deadlock in orchestrator
refactor: extract prompt builder from runner
```

PR'ler açıklama, test notları ve UI değişiklikleri için ekran görüntüsü içermelidir.

---

Built with ❤️ using Go, Expo, and SQLite.
