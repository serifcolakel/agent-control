# Task-04: System Monitor Panel

## Amaç

office.py'nin sol sidebar System Monitor bölümünü: CPU/RAM bar'ları, process list ve native services list'i native React bileşenlerine taşımak.

## Kapsam

- CPU ve RAM usage bar'ları (percentage + visual bar)
- Agent-related process list (OpenCode, Codex, Claude, Gemini)
- Native launchctl services listesi
- OpenCode indicator dot

## Referans

- `office.py:214-255` (get_system_info)
- `office.py:2592-2650` (pollSysInfo JS)
- `desktop/src/api/system.queries.ts`
- `desktop/src/types/api.ts` (StateItem)

## Yapılacaklar

- [ ] Rust `get_system_info` command → CPU%, RAM%, process list, native_services
- [ ] `desktop/src/features/dashboard/SystemMonitor.tsx`
- [ ] `desktop/src/features/dashboard/MonitorBar.tsx` — reusable bar component
- [ ] `desktop/src/features/dashboard/ProcessList.tsx`
- [ ] `desktop/src/features/dashboard/NativeServices.tsx`
- [ ] TanStack Query polling (5sn interval)

## Kabul Kriterleri

- CPU/RAM bar genişliği sysinfo'ya göre animasyonlu güncellenir
- Process list aktif/idle badge gösterir
- launchctl services RUNNING/STOPPED olarak listelenir

## Önerilen Skilller

`tauri-v2`, `tanstack-query-best-practices`
