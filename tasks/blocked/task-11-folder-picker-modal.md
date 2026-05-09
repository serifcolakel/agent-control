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


---
### Supervisor Handoff
- Status: blocked
- Summary: Folder picker modalını yeni `FolderPickerModal` yapısına ayırdım, directory listesi için `DirList` ve `DirItem` bileşenlerini ekledim, target/open bilgisini `useUiStore` içine taşıyıp `AppShell` entegrasyonunu güncelledim. `tsc -b` geçti; test suite ise mevcut ortam uyumsuzluğu nedeniyle başlayamadı.

#### Blockers
- Açık `po-ready` issue listesinde bu task ile eşleşen uygun GitHub issue bulunamadı; ayrıca `gh issue view 11 --comments` repository tarafında deprecated projects/GraphQL hatası verdi.
- `pnpm --dir desktop test` mevcut Node/rolldown uyumsuzluğu nedeniyle startup aşamasında fail oluyor (`node:util` içinde `styleText` export hatası).

#### Next Action
- Uygun GitHub issue numarasını netleştir ya da bu task için issue oluştur; ardından commit/push/PR/close akışını çalıştır ve testi Node 20.19+ ile tekrar doğrula.
