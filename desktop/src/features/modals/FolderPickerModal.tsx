import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFsDirs } from '@/api/fs.queries';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DirList } from '@/features/filepicker/DirList';

type FolderPickerModalProps = {
  open: boolean;
  target: 'working' | 'task';
  startPath: string;
  onOpenChange: (open: boolean) => void;
  onSelect: (path: string) => void;
};

export function FolderPickerModal({
  open,
  target,
  startPath,
  onOpenChange,
  onSelect,
}: FolderPickerModalProps) {
  const [path, setPath] = useState(startPath || '.');
  const query = useFsDirs(path);

  useEffect(() => {
    if (!open) {
      return;
    }
    setPath(startPath || '.');
  }, [open, startPath]);

  const currentPath = query.data?.path || path || '.';
  const parentPath = query.data?.parent ?? null;
  const items = query.data?.items ?? [];

  const openDirectory = (nextPath: string) => {
    setPath(nextPath || '.');
  };

  const selectCurrentPath = () => {
    onSelect(currentPath);
    onOpenChange(false);
  };

  const goUp = () => {
    setPath(parentPath || '.');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="!w-[min(94vw,72rem)] !max-w-none !grid-rows-[auto_minmax(0,1fr)]">
        <DialogHeader className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <DialogTitle>Folder Picker</DialogTitle>
            <DialogDescription>Current path, parent navigation ve target assignment ile klasör seç.</DialogDescription>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge tone="muted">target: {target}</Badge>
              <span className="truncate font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
                {currentPath || '.'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={selectCurrentPath}>
              <Check size={12} />
              Use Path
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={goUp} disabled={!parentPath}>
              Up
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </div>
        </DialogHeader>

        <DialogBody className="pt-4">
        <div className="min-h-0">
          <DirList
            currentPath={currentPath}
            parentPath={parentPath}
            items={items}
            isLoading={query.isLoading}
            isError={query.isError}
            onOpenDirectory={openDirectory}
            onGoUp={goUp}
          />
        </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
