# Task-12: Missing TanStack Query Hooks — Secrets/Prompts/System

## Amaç

office.py'nin tüm API endpoint'leri için TanStack Query hooks eksiklerini tamamlamak: secrets CRUD, prompts list, system info, notification test.

## Kapsam

- `GET /api/secrets` + `POST /api/secrets` (reveal param)
- `GET /api/prompts` (engine/prompts + reference/\*.md)
- `POST /api/test/notification` (Telegram test)
- `GET /api/version` (auto-reload trigger)
- `GET /api/sysinfo` → system queries (Task-04'te)

## Referans

- `office.py:543-566` (GET prompts, secrets, settings)
- `office.py:616-648` (POST secrets, test notification)
- `desktop/src/api/secrets.queries.ts`
- `desktop/src/api/secrets.mutations.ts`
- `desktop/src/api/prompts.queries.ts`
- `desktop/src/api/system.queries.ts`

## Yapılacaklar

- [ ] `desktop/src/api/secrets.queries.ts` → useSecrets, useSecretsRevealed
- [ ] `desktop/src/api/secrets.mutations.ts` → useUpdateSecrets
- [ ] `desktop/src/api/prompts.queries.ts` → usePromptLibrary
- [ ] `desktop/src/api/system.queries.ts` → useSystemInfo, refetchInterval
- [ ] `desktop/src/api/system.mutations.ts` → useTestNotification
- [ ] Zod schemas (SecretsResponse, PromptLibraryResponse, SystemInfo)

## Kabul Kriterleri

- Tüm query function'ları TanStack Query pattern'e uygun
- Optimistic update secrets mutation için uygun structure

## Önerilen Skilller

`tanstack-query-best-practices`, `typescript-advanced-types`


---
### Supervisor Handoff
- Status: success
- Summary: desktop/src/api/secrets.queries.ts, desktop/src/api/secrets.mutations.ts ve desktop/src/api/system.mutations.ts eklendi; secrets hook/mutation akışı ayrı modüllere taşındı. desktop/src/api/prompts.queries.ts, desktop/src/api/system.queries.ts, desktop/src/api/keys.ts ve desktop/src/types/system.ts güncellendi; `/api/version` için polling hook eklendi. ConfigModal ve AppShell yeni hook’lara bağlandı, UI reload tetikleme davranışı kuruldu. `pnpm -s tsc -b`, `pnpm -s lint` ve `pnpm -s test` başarılı.

#### Blockers
- None

#### Next Action
- İstersen bu değişiklikleri GitHub issue branch’ine stage/commit/push/PR akışıyla ayrıca tamamlayayım.
