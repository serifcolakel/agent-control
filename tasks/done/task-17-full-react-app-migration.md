# Task-17: Migration — iframe App.tsx → Full React App

## Amaç

Mevcut `desktop/src/app.tsx` iframe embed yerine, Task-01-16'da implement edilen tüm native React bileşenlerini birleştiren tam React uygulamasına geçiş.

## Kapsam

- `app.tsx` rewrite: iframe yerine AppLayout + Dashboard + Modals composition
- Header: AppHeader (Control Plane, Configure, Reset, Panel toggles)
- Left sidebar: SystemMonitor + ProcessList + NativeServices
- Center: DeskScene (3D) + EventLog + MusicWidget
- Right sidebar: AgentCards list
- Footer: AppFooter stats
- Modals (conditional render based on useUiStore): ControlPlaneModal, ConfigModal, PromptEditorModal, DossierModal, TaskModal, RuntimeInspectorModal, FolderPickerModal

## Referans

- `desktop/src/app.tsx` (mevcut iframe implementation)
- `desktop/src/stores/ui.store.ts` (modal open states)
- Tüm Task-01-16 bileşenleri

## Yapılacaklar

- [ ] `desktop/src/app.tsx` rewrite — full component tree
- [ ] Modal conditional rendering (zustand store'dan controlPlaneOpen, configOpen, etc.)
- [ ] SSE stream → Zustand pipeline initialization (app mount'ta)
- [ ] Sidecar connection status indicator (header'da)
- [ ] E2E test setup (VITE_E2E_BASE_URL mode)

## Kabul Kriterleri

- office.py iframe kaldırılır
- Native React dashboard full özellik seti ile çalışır
- Tüm modals useUiStore state'ine göre açılır/kapanır
- Sidecar bağlantısı koptuğunda error state gösterilir

## Önerilen Skilller

`react-dev`, `tauri-v2`, `zustand`


---
### Supervisor Handoff
- Status: success
- Summary: `desktop/src/features/modals/FolderPickerModal.tsx` içindeki ana aksiyon etiketini e2e beklentisiyle uyumlu hale getirip `Use Path` yaptım. Mevcut full React shell, modal koşullu render yapısı ve SSE/Zustand akışı zaten yerindeydi; doğrulamada `pnpm -s tsc -b`, `pnpm -s lint` ve `pnpm -s test:e2e` geçti.

#### Blockers
- None

#### Next Action
- İstersen sonraki adım olarak bu değişikliği task board kaydına yansıtıp commit/push/PR akışını çalıştır.
