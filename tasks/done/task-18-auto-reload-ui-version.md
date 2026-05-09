# Task-18: Auto-Reload + UI Version Hing

## Amaç

office.py'nin `/api/version` endpoint'ini ve auto-reload (file watch) mekanizmasını Tauri tarafında implement etmek. office.py dosyası değiştiğinde UI'ı yeniden yükleyen mekanizma.

## Kapsam

- `/api/version` endpoint: office.py mtime döndürür
- Frontend version polling (2.5sn interval)
- Version değiştiğinde `location.reload()`
- Rust sidecar lifecycle: office.py başlatma, port discovery, auto-reload watch

## Referans

- `office.py:494-499` (GET /api/version)
- `office.py:2186-2200` (checkUiVersion JS)
- `desktop/src-tauri/src/sidecar.rs`
- `desktop/src-tauri/src/lib.rs`
- `tauri-v2` skill (sidecar)

## Yapılacaklar

- [ ] Rust `get_version` command → office.py mtime
- [ ] `desktop/src/hooks/useUiVersion.ts` — polling hook
- [ ] Version değiştiğinde reload logic (window.location.reload)
- [ ] Sidecar process spawn + health probe
- [ ] Dev mode: VITE_E2E=1 → direct URL bypass

## Kabul Kriterleri

- office.py dosyası değiştiğinde tarayıcı otomatik reload eder
- Version check API çağrısı doğru mtime döndürür
- Dev mode'da E2E base URL direkt kullanılır

## Önerilen Skilller

`tauri-v2`


---
### Supervisor Handoff
- Status: success
- Summary: Tauri tarafına `get_version` komutu eklendi, office.py mtime çözümü `sidecar.rs` içinde merkezi hale getirildi, UI version polling ayrı `useUiVersion` hook'una taşındı ve `AppShell` yeni hook'u kullanacak şekilde güncellendi. Doğrulama geçti: `cargo check --manifest-path desktop/src-tauri/Cargo.toml`, `pnpm -s tsc -b`, `pnpm -s lint`. Commit: `c2afc2c`.

#### Blockers
- None

#### Next Action
- PO-ready GitHub issue ile birebir eşleşen kayıt bulunmadığı için PR/issue kapanış akışı uygulanmadı; istersen bu commit için bir issue numarası ver veya mevcut branch üzerinden PR açma adımını tamamlayayım.
