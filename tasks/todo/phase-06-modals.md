# Phase 6 — Modals

## Goal
Port every modal in office.py to its own feature module: Agent Control Plane, Configuration, Prompt Editor, Runtime Inspector, Folder Picker, Dossier, Task Detail.

## Steps
1. `features/agent-control-plane/` — 3-column shadcn `Dialog`. Form via React Hook Form + Zod. Live preview pane on the right. Mutations from Phase 2.
2. `features/configuration/` — settings + secrets KV with reveal toggle, `useUpdateSettings` mutation, test-notification button, embedded Runtime Inspector.
3. `features/prompt-editor/` — 3-column dialog: file list (radio cards driven by `selectedPromptLibraryIdx` Zustand state), textarea editor, suggestions + AI improve panel with editable instruction (persisted via Zustand `persist` middleware).
4. `features/runtime-inspector/` — read-only diagnostics grid, also embeddable inline.
5. `features/folder-picker/` — uses `@tauri-apps/plugin-dialog` `open({ directory: true })` AND a custom in-app browser via `/api/fs/dirs` for in-project paths.
6. `features/dossier/` — agent deep-dive: stats grid + 2-column body (operation timeline left, terminal feed right driven by `agentStates$` filtered to that agent).
7. `features/task-detail/` — `react-markdown` + `remark-gfm`. "VIEW ON LINEAR" button uses `@tauri-apps/plugin-shell` `open(url)`.

## Acceptance
- [ ] All seven modals open via header buttons or row clicks; ESC closes.
- [ ] Optimistic updates keep the UI responsive; rollback works on simulated failure.
- [ ] Prompt Editor improve flow aborts when the modal closes mid-request.
- [ ] Folder Picker returns a valid path string in both native and in-app modes.

## Verification
- Manual: open each modal, perform its primary action, confirm DB state changes via SQLite CLI.
