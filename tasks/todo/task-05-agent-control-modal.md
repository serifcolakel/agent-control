# Task-05: Agent Control Modal — CRUD Agent Forms

## Amaç

office.py'nin Agent Control modal'ını: agent listesi, form fields (id/role/provider/cli/launchd/state mapping), save/delete/preview aksiyonlarını taşımak.

## Kapsam

- Agent listesi (selectAgent)
- Form field'ları: ID, Role, Provider, CLI Tool, CLI Command, Model, Task Source, Launchd, Working Dir, Prompt
- Source type toggle (local/github/linear)
- Launchd mode toggle (daemon/job)
- Save/Delete/New/Refresh butonları
- Task preview pane

## Referans

- `office.py:1821-1911` (ctrl modal HTML)
- `office.py:2806-3481` (JS ctrl logic)
- `desktop/src/api/agents.mutations.ts`
- `desktop/src/api/agents.queries.ts`

## Yapılacaklar

- [ ] `desktop/src/features/modals/ControlPlaneModal.tsx`
- [ ] `desktop/src/features/forms/AgentForm.tsx`
- [ ] `desktop/src/features/forms/AgentFormFields.tsx`
- [ ] `desktop/src/features/forms/TaskSourceSelect.tsx`
- [ ] Form validation (zod schema)
- [ ] TanStack Query mutations: upsertAgent, deleteAgent
- [ ] Folder picker integration

## Kabul Kriterleri

- Yeni agent oluşturulabilir / mevcut düzenlenebilir / silinebilir
- Provider=cli seçildiğinde CLI Command otomatik generate edilir
- Task preview doğru source'a göre önizleme gösterir

## Önerilen Skilller

`tauri-v2`, `shadcn`, `tanstack-query-best-practices`
