# Task-02: Agent State Dashboard — 3D Desk View + Cards

## Amaç

office.py'nin 3D desk viewport ve agent card bileşenlerini React/shadcn ile native olarak implement etmek. office.py'nin CSS desk/monitor avatar rendering'ini React bileşenlerine taşımak.

## Kapsam

- 3D perspective desk container (CSS 3D transforms)
- Hover tooltip ile agent task bilgisi
- DiceBear Bottts avatar + status ring + dot
- Monitor screen content rendering
- Agent card (icon-status versiyonu)

## Referans

- `office.py:933-1059` (3D desk CSS)
- `office.py:2449-2494` (agent card JS rendering)
- `desktop/src/stores/agents.store.ts`

## Yapılacaklar

- [x] `desktop/src/features/dashboard/DeskScene.tsx` — 3D perspective layout
- [x] `desktop/src/features/dashboard/Desk3D.tsx` — Single desk component
- [x] `desktop/src/features/dashboard/Workstation.tsx` — Monitor + desk surface
- [x] `desktop/src/features/dashboard/DeskTooltip.tsx` — Hover task tooltip
- [x] `desktop/src/features/dashboard/AgentAvatar.tsx` — DiceBear + status ring
- [x] `desktop/src/features/dashboard/AgentCard.tsx` — Sidebar card component
- [x] Zustand selector pattern ile state binding

## Kabul Kriterleri

- 3D desk animasyonları (float, hover transform) office.py ile birebir eşleşir
- Agent card tıklandığında dossier modal açılır
- Status badge (Working/Idle/Offline) doğru gösterilir

## Önerilen Skilller

`frontend-design`, `shadcn`, `tailwind-v4-shadcn`
