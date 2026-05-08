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

- [ ] `desktop/src/features/modals/TaskModal.tsx`
- [ ] `desktop/src/api/linear.queries.ts` → useLinearIssue query
- [ ] Markdown render (marked.js integration)
- [ ] TanStack Query: useQuery + isLoading + isError states

## Kabul Kriterleri

- Task ID girildiğinde Linear'dan issue çekilir
- Markdown description doğru render edilir
- Error durumunda hata mesajı gösterilir

## Önerilen Skilller

`tanstack-query-best-practices`
