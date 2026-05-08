# Task-16: UTC Clock + SFX Audio Feedback

## Amaç

office.py'nin clock widget'ı (UTC time + date) ve Web Audio API SFX (task start/done/status change tones) sistemlerini taşımak.

## Kapsam

- Clock widget: UTC time (HH:MM:SS) + date (DAY · MON DD · YYYY)
- Footer UTC clock sync
- Web Audio API tone generator (taskStart: D-F#-A rising chime, taskDone: G-E-C descending, statusChange: blip)
- Trigger on SSE state changes (prev vs next state diff)

## Referans

- `office.py:1189-1200` (clock CSS)
- `office.py:2079-2091` (clock JS)
- `office.py:2202-2239` (SFX audio)
- `desktop/src/features/dashboard/ClockWidget.tsx`
- `desktop/src/lib/audio.ts`

## Yapılacaklar

- [ ] `desktop/src/features/dashboard/ClockWidget.tsx`
- [ ] `desktop/src/lib/audio.ts` — Tone function (frequency, type, timing)
- [ ] `desktop/src/lib/sfx.ts` — sfx object (taskStart, taskDone, statusChange)
- [ ] SSE state diff logic → trigger SFX
- [ ] 1sn interval clock update

## Kabul Kriterleri

- Clock her saniye güncellenir (UTC)
- Agent task_start → taskStart tone çalar
- Agent task_done → taskDone tone çalar
- Agent status değiştiğinde → statusChange tone çalar

## Önerilen Skilller

`frontend-design`
