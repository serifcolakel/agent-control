import { ChevronUp, FolderOpen, Loader2 } from 'lucide-react';
import type { FsDirEntry } from '@/types/api';
import { DirItem } from './DirItem';

type DirListProps = {
  currentPath: string;
  parentPath: string | null;
  items: FsDirEntry[];
  isLoading: boolean;
  isError: boolean;
  onOpenDirectory: (path: string) => void;
  onGoUp: () => void;
};

export function DirList({
  currentPath,
  parentPath,
  items,
  isLoading,
  isError,
  onOpenDirectory,
  onGoUp,
}: DirListProps) {
  const directories = items.filter((item) => item.is_dir);

  return (
    <div className="rounded-lg border border-border bg-surface-high/70 p-2">
      <button
        type="button"
        onClick={onGoUp}
        disabled={!parentPath}
        className="mb-2 flex w-full items-center justify-between rounded-md border border-border bg-surface-low px-3 py-2 text-left text-xs text-on-surface-muted transition disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className="inline-flex items-center gap-2">
          <ChevronUp size={12} />
          <span className="font-mono uppercase tracking-[0.18em]">Up</span>
        </span>
        <span className="max-w-[60%] truncate font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-soft">
          {parentPath ?? 'root'}
        </span>
      </button>

      <div className="mb-2 rounded-md border border-border bg-surface-low/80 px-3 py-2">
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Current path</div>
        <div className="mt-1 break-all font-mono text-[11px] text-on-surface-soft">{currentPath || '.'}</div>
      </div>

      {isLoading && (
        <div className="flex items-center gap-2 px-3 py-4 text-xs text-on-surface-muted">
          <Loader2 size={12} className="animate-spin" />
          Loading directories...
        </div>
      )}

      {isError && !isLoading && (
        <div className="px-3 py-4 text-xs text-destructive">Directory listing failed.</div>
      )}

      {!isLoading && !isError && !directories.length && (
        <div className="px-3 py-4 text-xs text-on-surface-muted">No subdirectories found.</div>
      )}

      <div className="space-y-2">
        {directories.map((item) => (
          <DirItem key={item.path} name={item.name} path={item.path} onOpen={() => onOpenDirectory(item.path)} />
        ))}
      </div>

      {!isLoading && !isError && directories.length > 0 && (
        <div className="mt-2 flex items-center gap-2 px-1 text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
          <FolderOpen size={11} />
          {directories.length} folders
        </div>
      )}
    </div>
  );
}
