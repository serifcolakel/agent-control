# Task-07: Prompt Editor Modal — 3-Column Library/Suggestions/AI

## Amaç

office.py'nin Prompt Editor modal'ını: existing prompt library, editor textarea, suggestions panel, AI improve (OpenRouter) akışını taşımak.

## Kapsam

- 3-column grid: prompt library list / textarea editor / suggestions panel
- Prompt library (engine/prompts + reference/*.md dosyaları)
- Suggestions dropdown + preview textarea
- New/Save/Delete/Insert/Replace butonları
- OpenRouter AI improve endpoint (`/api/prompt/improve`)
- Prompt suggestions JSON persistence via settings

## Referans

- `office.py:1970-2022` (prompt modal HTML)
- `office.py:3013-3148` (prompt suggestions + improve logic)
- `desktop/src/api/prompts.queries.ts`
- `desktop/src/api/prompt.mutations.ts`

## Yapılacaklar

- [ ] `desktop/src/features/modals/PromptEditorModal.tsx`
- [ ] `desktop/src/features/editor/PromptLibrary.tsx`
- [ ] `desktop/src/features/editor/PromptTextarea.tsx`
- [ ] `desktop/src/features/editor/SuggestionPanel.tsx`
- [ ] TanStack Query: usePromptLibrary, useSavePrompt
- [ ] AI improve mutation with loading state

## Kabul Kriterleri

- Prompt library dosyaları listelenir, seçildiğinde editor'a yüklenir
- Suggestions CRUD çalışır ve settings'e persist eder
- AI improve butonu loading gösterir ve sonucu editöre yazar

## Önerilen Skilller

`tauri-v2`, `shadcn`, `tanstack-query-best-practices`


---
### Supervisor Handoff
- Status: blocked
- Summary: Prompt Editor modalını 3 kolonlu yapıya ayırdım; PromptLibrary, PromptTextarea ve SuggestionPanel componentlerini ekledim. Suggestion CRUD artık settings üzerinden `PROMPT_SUGGESTIONS_JSON` ile persist ediyor, AI improve akışı loading state ile çalışıyor ve ilgili import zinciri yeni `PromptEditorModal` üzerinden bağlandı. `pnpm -s tsc -b`, `pnpm -s lint` ve hedefli `vitest run tests/prompt.store.test.ts` geçti; tam `pnpm -s test` ise mevcut repo içindeki ilgisiz `tests/log-filter.pipeline.test.ts` kırığı nedeniyle başarısız oldu.

#### Blockers
- `desktop/tests/log-filter.pipeline.test.ts` içinde mevcut bir kırık var; bu task ile ilgili olmayan test suite hatası tam doğrulamayı engelliyor.

#### Next Action
- Önce `tests/log-filter.pipeline.test.ts` hatasını düzeltip sonra `pnpm -s test` ile tam suite'i yeniden çalıştır.
