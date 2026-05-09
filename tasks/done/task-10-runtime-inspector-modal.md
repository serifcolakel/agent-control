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


---
### Supervisor Handoff
- Status: success
- Summary: Runtime Inspector modalını parçalara ayırdım ve yeni `RuntimeInspectorModal`, `InspectorCard`, `InspectorTableCounts` ve `InspectorEvents` bileşenlerini ekledim. Modal artık `useRuntimeInspector(open)` ile sadece açıkken fetch ediyor; mevcut inline/dashboard görünümü de aynı yeni parçalardan besleniyor. Doğrulama olarak `rtk pnpm -s tsc -b`, `rtk pnpm -s lint` ve `rtk pnpm -s test` başarıyla geçti.

#### Blockers
- None

#### Next Action
- İstersen bir sonraki adımda desktop uygulamasında Runtime Inspector modalini açıp görsel/işlevsel kontrol yapabilir veya bu değişiklikleri sadece ilgili dosyalarla stage edip commit/PR akışına taşıyabilirim.
