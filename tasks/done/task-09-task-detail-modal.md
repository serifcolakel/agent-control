# Task-09: Task Detail Modal + Linear Issue Fetch

## Amaç

office.py'nin Task modal'ını: Linear issue fetch, markdown render (marked.js), Linear link ile taşımak.

## Kapsam

- Task ID header (tag + Linear API bilgi)
- Description markdown render
- Linear issue link ("VIEW ON LINEAR ↗")
- Loading state
- Error state (NoKey, NotFound, API error)

## Referans

- `office.py:1800-1819` (task modal HTML)
- `office.py:2703-2717` (openTask JS)
- `office.py:754-765` (_fetch_linear)
- `desktop/src/api/linear.queries.ts`
- `desktop/src/types/api.ts` (LinearIssue schema)

## Yapılacaklar

- [x] `desktop/src/features/modals/TaskModal.tsx`
- [x] `desktop/src/api/linear.queries.ts` → useLinearIssue query
- [x] Markdown render (marked.js integration)
- [x] TanStack Query: useQuery + isLoading + isError states

## Kabul Kriterleri

- Task ID girildiğinde Linear'dan issue çekilir
- Markdown description doğru render edilir
- Error durumunda hata mesajı gösterilir

## Önerilen Skilller

`tanstack-query-best-practices`


---
### Supervisor Handoff
- Status: success
- Summary: Task modal'ı `desktop/src/features/modals/TaskModal.tsx` altında taşıdım; Linear issue fetch artık `useLinearIssue` ile yapılıyor, `marked` ile markdown HTML'e çevriliyor ve loading/error states eklendi. Eski `TaskDetailDialog` yolu uyumluluk için re-export olarak bırakıldı, `AppShell` yeni modal yolunu kullanıyor.

#### Blockers
- `pnpm -C desktop test` mevcut ortamda `rolldown` kaynaklı `node:util` `styleText` eksikliği nedeniyle çalışmıyor; bu Node/runtime uyumsuzluğu task kodundan bağımsız.

#### Next Action
- Node 20.19+ ortamında test suite'i yeniden çalıştır ve istersen bu task'ı ilgili issue/PR akışına bağla.
