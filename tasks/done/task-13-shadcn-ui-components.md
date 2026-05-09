# Task-13: Shadcn UI Component Port — Dialog, Button, Input, Select

## Amaç

office.py'nin kullandığı UI primitive'lerini (dialog backdrop, btn classes, input/select) shadcn/components.tsx pattern'i ile implement etmek.

## Kapsam

- Modal backdrop + open/close state (Dialog shadcn component)
- Button variants: primary, ghost, secondary, gold
- Input + Select styling (cyberpunk dark theme)
- Panel resizer (drag-to-resize sidebar)
- Filter pill button
- Info tooltip (hover badge)

## Referans

- `office.py:778-1515` (TEMPLATE CSS — all design tokens)
- `desktop/src/components/ui/` (existing shadcn)
- `desktop/src/index.css` (Tailwind v4 theme)
- `shadcn` skill

## Yapılacaklar

- [ ] shadcn Dialog component (office.py modal pattern adaptasyonu)
- [ ] Button variants matching office.py btn classes
- [ ] Input/Select matching ctrl-input/ctrl-select
- [ ] `desktop/src/components/ui/FilterPill.tsx`
- [ ] `desktop/src/components/InfoTip.tsx` → shadcn Tooltip ile replace
- [ ] Panel resizer hook: `usePanelResize()`

## Kabul Kriterleri

- office.py CSS token'ları shadcn theme varsayılanına eşlenir
- Modal backdrop blur + fade-in animasyonu çalışır
- Info tooltip hover'da görünür, Escape ile kapanır

## Önerilen Skilller

`shadcn`, `tailwind-v4-shadcn`, `frontend-design`


---
### Supervisor Handoff
- Status: success
- Summary: Task-13 shadcn UI primitive’lerini tamamladım: Button varyantlarını (primary/ghost/secondary/gold) genişlettim, Dialog’a blur+fade animasyonu ekledim, Select ve FilterPill bileşenlerini ekledim, SuggestionPanel’i shadcn Select’e taşıdım, TaskModal’da gold aksiyonunu bağladım ve AppShell için usePanelResize sarmalayıcısı ekledim. `pnpm -s tsc -b`, `pnpm -s lint` ve `pnpm -s test` geçti. Commit `d848866` olarak pushlandı; mevcut PR #1 güncellendi.

#### Blockers
- None

#### Next Action
- PR #1 üzerinden review alın. Özellikle dialog animasyonları, select dropdown davranışı ve header/button varyant görselleri kontrol edilsin.
