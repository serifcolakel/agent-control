import { FolderOpen } from 'lucide-react';

type DirItemProps = {
  name: string;
  path: string;
  onOpen: () => void;
};

export function DirItem({ name, path, onOpen }: DirItemProps) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center justify-between rounded-md border border-border bg-surface-high px-3 py-2 text-left transition hover:border-primary/40 hover:bg-surface"
    >
      <span className="min-w-0">
        <span className="block truncate font-display text-sm font-semibold text-on-surface">{name}</span>
        <span className="block truncate font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
          {path}
        </span>
      </span>
      <FolderOpen size={12} className="shrink-0 text-primary" />
    </button>
  );
}
