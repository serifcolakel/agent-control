# Task-08: Dossier Modal — Agent Detail Timeline + Terminal

## Amaç

office.py'nin Dossier modal'ını: agent avatar, stats grid, operation timeline (history + active task), live terminal feed (logs) ve aksiyon butonlarını taşımak.

## Kapsam

- Agent emoji + name + status badge header
- Stats grid: tasks completed, current status, node state
- Operation timeline (scrollable column): history items + active task (gold dot)
- Live terminal feed (scrollable column): logs with color coding
- Footer aksiyonlar: Run Once, Clear Cooldown, Halt Node, Install, Uninstall, Reboot

## Referans

- `office.py:1764-1798` (dossier HTML)
- `office.py:2652-2700` (dossier JS open/render)
- `desktop/src/stores/agents.store.ts`
- `desktop/src/types/api.ts`

## Yapılacaklar

- [ ] `desktop/src/features/modals/DossierModal.tsx`
- [ ] `desktop/src/features/dossier/StatsGrid.tsx`
- [ ] `desktop/src/features/dossier/OperationTimeline.tsx`
- [ ] `desktop/src/features/dossier/LiveTerminalFeed.tsx`
- [ ] `desktop/src/features/dossier/DossierFooter.tsx`
- [ ] TanStack Query: useAgentAction mutation
- [ ] TanStack Query: useRuntimeInspector (lazy, modal open'ta)

## Kabul Kriterleri

- Timeline'da aktif task gold dot ile işaretli
- Terminal feed error/warn/task/ok renk kodlaması
- Reboot butonu agent'ı restart eder

## Önerilen Skilller

`tauri-v2`, `shadcn`
