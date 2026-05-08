import { useEffect, useState } from 'react';
import { ChevronUp, FolderOpen, HardDriveUpload, RotateCcw } from 'lucide-react';
import { open as openNativeDialog } from '@tauri-apps/plugin-dialog';
import { useFsDirs } from '@/api/fs.queries';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

type FolderPickerDialogProps = {
  open: boolean;
  startPath: string;
  onOpenChange: (open: boolean) => void;
  onSelect: (path: string) => void;
};

export function FolderPickerDialog({ open, startPath, onOpenChange, onSelect }: FolderPickerDialogProps) {
  const [path, setPath] = useState(startPath);
  const [mode, setMode] = useState<'browser' | 'native'>('browser');
  const query = useFsDirs(path);

  useEffect(() => {
    if (open) {
      setPath(startPath || '.');
      setMode('browser');
    }
  }, [open, startPath]);

  const items = query.data?.items ?? [];
  const currentPath = query.data?.path ?? path;
  const parentPath = query.data?.parent ?? null;

  const browsePath = async (nextPath: string) => {
    setPath(nextPath);
  };

  const selectNative = async () => {
    const selected = await openNativeDialog({ directory: true, multiple: false, title: 'Select folder' });
    if (typeof selected === 'string' && selected.trim()) {
      onSelect(selected);
      onOpenChange(false);
    }
  };

  const handleSelect = () => {
    const selected = query.data?.path || '';
    if (!selected) {
      return;
    }
    onSelect(selected);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <DialogTitle>Folder Picker</DialogTitle>
            <DialogDescription>Yerel dialog veya proje içi tarayıcı ile klasör seç.</DialogDescription>
          </div>
          <Badge tone="muted">{mode === 'native' ? 'native' : 'browser'}</Badge>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_320px]">
          <section className="rounded-lg border border-border bg-surface-low/70 p-4">
            <div className="flex items-center gap-2">
              <Input value={path} onChange={(event) => setPath(event.target.value)} className="h-8" />
              <Button type="button" variant="outline" size="sm" onClick={() => browsePath(path || '.')}><RotateCcw size={12} />Browse</Button>
            </div>

            <div className="mt-3 flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
              <span className="font-mono">{currentPath || '.'}</span>
            </div>

            <div className="mt-3 max-h-[52vh] overflow-auto rounded border border-border bg-surface-high/70 p-2">
              <button
                type="button"
                onClick={() => parentPath && browsePath(parentPath)}
                disabled={!parentPath}
                className="mb-2 flex w-full items-center justify-between rounded-md border border-border bg-surface-low px-3 py-2 text-left text-xs text-on-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="inline-flex items-center gap-2"><ChevronUp size={12} />Parent</span>
                <span>{parentPath ?? '-'}</span>
              </button>

              {query.isLoading && <div className="p-2 text-xs text-on-surface-muted">loading directories...</div>}
              {query.isError && <div className="p-2 text-xs text-destructive">Directory not found</div>}
              {!query.isLoading && !items.length && <div className="p-2 text-xs text-on-surface-muted">No subdirectories found</div>}
              {items.map((item) => (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => item.is_dir && browsePath(item.path)}
                  className="flex w-full items-center justify-between rounded-md border border-border bg-surface-high px-3 py-2 text-left text-xs transition hover:border-primary/40 hover:bg-surface"
                >
                  <span className="inline-flex min-w-0 items-center gap-2 truncate">
                    <FolderOpen size={12} className="shrink-0 text-primary" />
                    <span className="truncate">{item.name}</span>
                  </span>
                  <span className="text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">{item.is_dir ? 'dir' : 'file'}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-lg border border-border bg-surface-low/70 p-4">
            <div className="space-y-2">
              <Button type="button" variant={mode === 'browser' ? 'secondary' : 'outline'} className="w-full justify-start" onClick={() => setMode('browser')}>
                <FolderOpen size={12} /> In-app browser
              </Button>
              <Button type="button" variant={mode === 'native' ? 'secondary' : 'outline'} className="w-full justify-start" onClick={() => setMode('native')}>
                <HardDriveUpload size={12} /> Native dialog
              </Button>
            </div>

            <div className="mt-4 rounded border border-border bg-surface-high/70 p-3 text-xs text-on-surface-muted">
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface">Selected</div>
              <div className="mt-1 break-all font-mono text-[10px] text-on-surface-soft">{currentPath || path || '.'}</div>
            </div>

            <div className="mt-4 flex gap-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>Close</Button>
              {mode === 'native' ? (
                <Button type="button" className="flex-1" onClick={selectNative}>Pick Native</Button>
              ) : (
                <Button type="button" className="flex-1" onClick={handleSelect} disabled={!query.data?.path}>Use Path</Button>
              )}
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
