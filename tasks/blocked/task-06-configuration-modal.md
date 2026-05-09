# Task-06: Configuration Modal — Settings/Secrets KV + Runtime Inspector

## Amaç

office.py'nin Configuration modal'ını: runtime settings KV list, secrets KV list, inline runtime inspector ve test notification'ı taşımak.

## Kapsam

- KV list render: key (locked for defaults) + value + delete button
- Runtime settings (DEFAULT_RUNTIME_SETTINGS)
- Secrets (DEFAULT_RUNTIME_SECRETS, masked reveal)
- Inline runtime inspector preview
- Test notification butonu
- Load/Save aksiyonları

## Referans

- `office.py:1913-1948` (cfg modal HTML)
- `office.py:2849-2894` (KV row helpers)
- `desktop/src/api/settings.queries.ts`
- `desktop/src/api/settings.mutations.ts`

## Yapılacaklar

- [ ] `desktop/src/features/modals/ConfigModal.tsx`
- [ ] `desktop/src/features/forms/KvList.tsx` — generic KV list
- [ ] `desktop/src/features/forms/KvRow.tsx` — locked key variant
- [ ] `desktop/src/features/inspector/RuntimeInspectorInline.tsx`
- [ ] TanStack Query: useSettings, useSecrets, useUpdateSettings, useUpdateSecrets
- [ ] Reveal toggle (masked → plain text)

## Kabul Kriterleri

- Locked key'ler düzenlenemez, sadece value editable
- Custom key'ler eklenebilir ve silinebilir
- Test notification Telegram mesajı gönderir

## Önerilen Skilller

`tauri-v2`, `shadcn`


---
### Supervisor Handoff
- Status: blocked
- Summary: Configuration modal için `desktop/src/features/modals/ConfigModal.tsx`, `desktop/src/features/forms/KvRow.tsx`, `desktop/src/features/forms/KvList.tsx`, `desktop/src/features/inspector/RuntimeInspectorInline.tsx` eklendi; `desktop/src/features/configuration/ConfigurationDialog.tsx` yeni modalı dışa aktaracak şekilde uyumluluk katmanına çevrildi. `pnpm lint` ve `pnpm exec tsc -b` geçti, ancak test süreci mevcut başka bir kırık yüzünden ilerleyemedi.

#### Blockers
- Bu çalışmayla alakasız görünen `desktop/tests/log-filter.pipeline.test.ts` testleri 2 hata ile başarısız oldu; bu yüzden talimatlara göre commit/push/PR akışını durdurdum.
- Bu nedenle GitHub issue comment, label güncellemesi, close ve PR oluşturma adımlarına geçilmedi.

#### Next Action
- Önce mevcut test kırığını düzeltip `desktop` içinde `pnpm test`i yeşile çek; ardından task-06 için commit/PR ve issue güncelleme akışını tekrar çalıştır.
