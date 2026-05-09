# Task-14: Layout Shell — Header + Resizable Panels + Footer

## Amaç

office.py'nin ana layout'unu: header (brand + actions), left/right resizable sidebar'lar, footer stats bar native React layout'a taşımak.

## Kapsam

- Header: brand logo, Control Plane / Configure / Reset / Panel toggle butonları
- Left sidebar (360px default, 260-620px min/max, collapsible)
- Right sidebar (360px default, 260-620px min/max, collapsible)
- Panel resizers (mousedown drag)
- Footer: health / active / working / blocked / events / UTC clock
- Connection status indicator

## Referans

- `office.py:783-857` (header CSS)
- `office.py:848-876` (left sidebar CSS)
- `office.py:1247-1285` (right sidebar CSS)
- `office.py:1287-1295` (footer CSS)
- `desktop/src/stores/ui.store.ts` (panel state)
- `desktop/src/stores/agents.store.ts` (selectors)

## Yapılacaklar

- [ ] `desktop/src/features/layout/AppHeader.tsx`
- [ ] `desktop/src/features/layout/AppLayout.tsx` (flex grid)
- [ ] `desktop/src/features/layout/ResizableSidebar.tsx`
- [ ] `desktop/src/features/layout/AppFooter.tsx`
- [ ] `desktop/src/hooks/usePanelResize.ts` (mousedown drag + localStorage persist)
- [ ] Zustand selectors: selectActiveCount, selectWorkingCount, selectBlockedCount, selectEventsCount

## Kabul Kriterleri

- Sol/sağ panel sürüklerek resize edilebilir (min/max limit dahilinde)
- Panel collapse toggle çalışır
- RESET butonu layout'u default'a döndürür
- Footer istatistikleri SSE update'e göre güncellenir

## Önerilen Skilller

`frontend-design`, `zustand`


---
### Supervisor Handoff
- Status: blocked
- Summary: Açık `po-ready` issue’lar içinde task-14 layout shell/header/footer kapsamına uyan bir GitHub issue bulamadım. `gh issue list` sonucunda görünen uygun adaylar farklı konulara ait (#14 agent lifecycle, #15 dashboard parity) ve mevcut local task dosyası GitHub issue ile bire bir eşleşmiyor.

#### Blockers
- Layout shell/header/footer için uygun açık GitHub issue yok.
- `gh issue view` klasik project alanı nedeniyle hata verdi; issue metadata doğrudan issue body/api üzerinden doğrulandı.
- Bu nedenle commit/push/PR akışına geçmeden önce net issue eşleştirmesi gerekli.

#### Next Action
- Task-14 için ya yeni bir GitHub issue oluşturun ya da mevcut `po-ready` listeden hangi issue’nun uygulanacağını netleştirin; eşleşme netleşince issue branch workflow’una devam edebilirim.
