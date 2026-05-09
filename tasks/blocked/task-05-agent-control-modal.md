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


---
### Supervisor Handoff
- Status: blocked
- Summary: Agent Control modalini modüler hale getirip CRUD akışını taşıdım: `desktop/src/features/modals/ControlPlaneModal.tsx`, `desktop/src/features/forms/{AgentForm.tsx,AgentFormFields.tsx,TaskSourceSelect.tsx,agent-form.schema.ts}`, `desktop/src/api/agents.mutations.ts`, `desktop/src/features/agent-control-plane/AgentControlPlaneDialog.tsx` ve `desktop/src/features/shell/AppShell.tsx` güncellendi. `pnpm -s tsc -b` ve `pnpm -s lint` geçti; ancak po-ready açık issue listesinde task-05 modal işiyle eşleşen bir GitHub issue yok, bu yüzden issue workflow tamamlanmadı.

#### Blockers
- Task-05 için uygun po-ready GitHub issue bulunamadı; açık po-ready issue'lar modal CRUD task'ı ile eşleşmiyor.
- `pnpm -s test` mevcut dalda `tests/log-filter.pipeline.test.ts` içinde 2 failing test gösterdi; bu değişiklikten bağımsız ama test suite yeşil değil.

#### Next Action
- Task-05'e uygun bir po-ready GitHub issue oluştur veya hangi issue'ya bağlamam gerektiğini netleştir; ardından commit/push/PR ve issue kapatma adımlarını tamamlayayım.
