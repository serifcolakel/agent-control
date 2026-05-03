# agent-ctrl Architecture

Bu repo artık tek paket yapısı ile çalışır: `engine/`.

## High-level Flow

1. `office.py`:
   - Dashboard + HTTP API katmanı.
   - Agent CRUD, prompt yönetimi, task listeleme gibi işlemler için `engine.control_plane.ControlPlane` kullanır.
   - Service lifecycle (`install/start/stop/restart`) için `engine.launchd` ve `engine.plist` kullanır.

2. `runner.py`:
   - Her agent için çalışma döngüsünü başlatır (`--once` veya sürekli loop).
   - Config yükleme: `engine.config`.
   - Tracker seçimi: `engine.tracker_*`.
   - Provider seçimi: `engine.provider_*`.
   - Orkestrasyon: `engine.orchestrator.Orchestrator`.

3. `engine.orchestrator`:
   - Task çekme, prompt üretimi, provider çalıştırma, sonuç işleme.
   - Durum/memory yazımı: `engine.memory`.
   - Task lifecycle yönetimi: tracker adaptörleri.

## Core Modules

- `engine/config.py`: `registry.json` tabanlı agent config modeli ve env override yükleme.
- `engine/control_plane.py`: Dashboard tarafı control-plane (DB + registry sync + prompt/settings/secrets).
- `engine/orchestrator.py`: Agent cycle yönetimi.
- `engine/provider_*.py`: LLM/CLI yürütme adaptörleri (`cli`, `claude`, `openai`, `noop`).
- `engine/tracker_*.py`: Task source adaptörleri (`linear`, `github`, `local`).
- `engine/plist.py`, `engine/launchd.py`: macOS launchd service üretimi ve yönetimi.
- `engine/office_registry.py`: Office görünümü için agent listesi projeksiyonu.
- `engine/legacy_import.py`: eski klasör/env yapılarından agent import dönüşümü.

## Runtime Data Layout

- `registry.json`: Agent tanımları (source of truth, control-plane ile sync edilir).
- `engine/data/agentctrl.db`: Control-plane veritabanı (agents/meta/settings/secrets).
- `engine/prompts/<agent>.md`: Agent prompt içerikleri.
- Agent runtime path’leri (lock/log/db/tasks) `registry.json -> runtime` altında tanımlıdır.

## Design Decision (Current)

- `agent_ctrl/` kaldırıldı.
- Duplicate modül yok; tüm runtime ve control-plane sorumluluğu `engine/` altında birleşik.
