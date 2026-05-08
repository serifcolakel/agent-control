# Task-10: Runtime Inspector Modal

## Amaç

office.py'nin Runtime Inspector modal'ını: DB table counts, last events, lock content grid view ile taşımak.

## Kapsam

- Agent bazlı grid: DB path, table counts (runs/handoffs/cooldowns/agent_events/kv_store)
- Last 8 events listesi
- Lock file content (exists check)
- Refresh butonu
- Modal open/close (useUiStore)

## Referans

- `office.py:2024-2038` (ins modal HTML)
- `office.py:3506-3552` (loadRuntimeInspector JS)
- `desktop/src/api/agents.queries.ts`
- `desktop/src/types/api.ts` (RuntimeInspectorResponse)

## Yapılacaklar

- [ ] `desktop/src/features/modals/RuntimeInspectorModal.tsx`
- [ ] `desktop/src/features/inspector/InspectorCard.tsx`
- [ ] `desktop/src/features/inspector/InspectorTableCounts.tsx`
- [ ] `desktop/src/features/inspector/InspectorEvents.tsx`
- [ ] TanStack Query: useRuntimeInspector (lazy, modal open'ta fetch)

## Kabul Kriterleri

- Her agent için ayrı card görünür
- DB MISS / DB OK badge'i gösterilir
- Lock content varsa gösterilir

## Önerilen Skilller

`shadcn`, `tanstack-query-best-practices`
