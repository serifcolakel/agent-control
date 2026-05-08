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
