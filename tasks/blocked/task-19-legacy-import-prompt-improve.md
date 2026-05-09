# Task-19: Legacy Import + Prompt Improve API (Rust Backend)

## Amaç

office.py'nin `/api/import/legacy` ve `/api/prompt/improve` endpoint'lerini Rust backend command olarak implement etmek.

## Kapsam

- `/api/import/legacy`: legacy folders → agent folders copy/mapping
- `/api/prompt/improve`: OpenRouter API call → prompt improvement
- Telegram notification (notification test + per-action messages)

## Referans

- `office.py:597-608` (POST /api/import/legacy)
- `office.py:649-703` (POST /api/prompt/improve)
- `office.py:623-648` (POST /api/test/notification)
- `engine/legacy_import.py`
- `desktop/src-tauri/src/lib.rs`

## Yapılacaklar

- [ ] Rust `import_legacy` command → agent folders copy
- [ ] Rust `improve_prompt` command → OpenRouter HTTP call (ureq/reqwest)
- [ ] Rust `test_notification` command → Telegram API
- [ ] TanStack Query mutations: useImportLegacy, useImprovePrompt, useTestNotification
- [ ] API key resolution (settings → secrets → env)

## Kabul Kriterleri

- Legacy folder import agent config üretir
- Prompt improve AI response'u döndürür
- Telegram test notification gönderir

## Önerilen Skilller

`tauri-v2`


---
### Supervisor Handoff
- Status: blocked
- Summary: Task-19 için Rust/Tauri backend command katmanı ve ilgili TanStack Query mutation’ları uygulandı; OpenRouter prompt improve, Telegram notification ve legacy import akışları eklendi. Kod doğrulamaları geçti, commit alındı ve `issue-12` branch’i push edildi. Ancak GitHub tarafında PR oluşturma ve issue güncelleme adımları PAT yetkisi nedeniyle tamamlanamadı.

#### Blockers
- GitHub PAT yetersiz: `gh pr create` sırasında `repository.defaultBranchRef` erişimi reddedildi (`Resource not accessible by personal access token`).
- Issue comment/label güncellemeleri de GitHub yetki hatası verdi; `blocked` label oluşturulamıyor (`HTTP 403`).
- Repo’da görünen label isimleri ile talimde geçen label’lar birebir eşleşmiyor gibi görünüyor (`dev-in-progress` bulunamadı).

#### Next Action
- Daha geniş yetkili bir GitHub token ile PR oluştur, ardından issue #12 için uygun mevcut label’ları kullanarak durum güncellemesini yap. Branch: `issue-12`, commit: `37cbd75`.
