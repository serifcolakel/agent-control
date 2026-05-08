# Task-15: Music Player Widget

## Amaç

office.py'nin YouTube iframe API music player widget'ını: play/pause, volume slider, progress bar, track name display native React'e taşımak.

## Kapsam

- YouTube IFrame API embed (lofi hip hop, video ID: jfKfPfyJRdk)
- Toggle panel (collapsed/expanded)
- Play/Pause button
- Volume range input
- Progress bar (current/duration)
- Track name display + toggle label

## Referans

- `office.py:1111-1187` (music widget CSS)
- `office.py:1682-1701` (music HTML)
- `office.py:2743-2804` (YouTube player JS)

## Yapılacaklar

- [ ] `desktop/src/features/music/MusicWidget.tsx`
- [ ] `desktop/src/features/music/MusicControls.tsx`
- [ ] YouTube IFrame API TypeScript wrapper
- [ ] `useYouTubePlayer` hook (play state, volume, progress)
- [ ] Zustand music state (optional) veya local component state

## Kabul Kriterleri

- YouTube player hidden iframe olarak yüklenir
- Play/Pause toggle çalışır
- Volume slider ses seviyesini günceller
- Panel collapsed/expanded toggle çalışır

## Önerilen Skilller

`frontend-design`
