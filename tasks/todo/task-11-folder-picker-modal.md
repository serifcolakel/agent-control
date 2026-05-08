# Task-11: Folder Picker Modal

## Amaç

office.py'nin Folder Picker modal'ını: directory listing, parent navigation, target assignment (working/task) ile taşımak.

## Kapsam

- `/api/fs/dirs` endpoint çağrısı
- Current path header
- Directory listesi (click → navigate)
- UP button (parent)
- SELECT button (assign to target)
- Target: 'working' (working dir) veya 'task' (local task path)

## Referans

- `office.py:1950-1968` (folder picker HTML)
- `office.py:3209-3281` (folder picker JS)
- `desktop/src/api/fs.queries.ts`

## Yapılacaklar

- [ ] `desktop/src/features/modals/FolderPickerModal.tsx`
- [ ] `desktop/src/features/filepicker/DirList.tsx`
- [ ] `desktop/src/features/filepicker/DirItem.tsx`
- [ ] TanStack Query: useFsDirs (path param ile)
- [ ] Target state management (zustand)

## Kabul Kriterleri

- Dizin tıklandığında içeri girer
- UP butonu parent'a döner
- SELECT target'a path'i atar

## Önerilen Skilller

`shadcn`, `tanstack-query-best-practices`
