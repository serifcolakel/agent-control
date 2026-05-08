# Task-03: Event Log with Filters

## Amaç

office.py'nin Event Log panelini filter pills, search input ve log sınıflandırma mantığıyla React'e taşımak.

## Kapsam

- Filter pills: ALL / PRE (task start) / POST (task done/error) / AGENT
- Search input ile real-time log filtreleme
- Log satırlarının tipine göre renk kodlaması (tagClass, tagText)
- 120 satır limit ile newest-first sıralama

## Referans

- `office.py:2497-2589` (event log rendering + filtering)
- `desktop/src/types/api.ts` (StateItem → logs array)

## Yapılacaklar

- [ ] `desktop/src/features/dashboard/EventLog.tsx`
- [ ] `desktop/src/features/dashboard/FilterPills.tsx`
- [ ] `desktop/src/features/dashboard/LogRow.tsx`
- [ ] Log normalization ve classification utility
- [ ] Zustand agents store'dan logs array'i çekme
- [ ] Scroll-to-bottom behavior

## Kabul Kriterleri

- Filter değiştiğinde sadece ilgili log satırları görünür
- Search input typing ile anlık filtreleme
- Log satırları agent ID ile etiketlenmiş (kısaltılmış)

## Önerilen Skilller

`frontend-design`, `shadcn`
