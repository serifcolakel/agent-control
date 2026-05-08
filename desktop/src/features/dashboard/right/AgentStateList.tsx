import { useMemo, useRef } from 'react';
import { Bot, Circle, FileText, FolderGit2, MessageSquareText, Sparkles } from 'lucide-react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { StateItem } from '@/types/api';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { getAgentStateTheme } from '@/features/viewport/three/state-theme';

type AgentStateListProps = {
  liveStates: StateItem[];
  onOpenDossier: (agentId: string) => void;
};

function StateIconRow({ active }: { active: boolean }) {
  return (
    <div className="flex items-center gap-2 text-on-surface-muted">
      <Bot size={12} className={cn(active && 'text-primary')} />
      <Circle size={10} className={cn(active ? 'text-success fill-success' : 'text-on-surface-muted')} />
      <FileText size={11} />
      <FolderGit2 size={11} />
      <MessageSquareText size={11} />
      <Sparkles size={11} className={cn(active && 'text-primary')} />
    </div>
  );
}

function AgentCard({ item, onOpenDossier }: { item: StateItem; onOpenDossier: (agentId: string) => void }) {
  const theme = getAgentStateTheme(item);

  return (
    <button
      type="button"
      onClick={() => onOpenDossier(item.id)}
      className="w-full rounded-lg border border-border bg-surface-high/75 p-3 text-left shadow-[0_8px_24px_hsl(212_50%_2%_/_0.2)] transition hover:border-primary/40 hover:bg-surface-high"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface-low text-lg">
              {item.emoji ?? '🤖'}
            </span>
            <div className="min-w-0">
              <div className="truncate font-mono text-xs uppercase tracking-[0.16em] text-on-surface">{item.id}</div>
              <div className="truncate text-[11px] text-on-surface-muted">{item.role ?? 'agent'}</div>
            </div>
          </div>
          <div className="mt-3 max-w-full truncate font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-soft">
            {item.task || 'idle'}
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Badge tone="outline" className={cn('border', theme.badgeClassName)}>
            <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: theme.accentColor }} />
            {item.status}
          </Badge>
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">{item.room}</span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-[repeat(3,minmax(0,1fr))] gap-2 text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
        <div className="rounded border border-border bg-surface-low px-2 py-1">history {item.history.length}</div>
        <div className="rounded border border-border bg-surface-low px-2 py-1">logs {item.logs.length}</div>
        <div className="rounded border border-border bg-surface-low px-2 py-1">{item.task_id ?? 'no task'}</div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <StateIconRow active={item.active} />
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
          {item.active ? 'refreshing' : 'paused'}
        </span>
      </div>
    </button>
  );
}

export function AgentStateList({ liveStates, onOpenDossier }: AgentStateListProps) {
  const parentRef = useRef<HTMLDivElement | null>(null);
  const list = useMemo(() => liveStates, [liveStates]);
  const shouldVirtualize = list.length > 20;

  const virtualizer = useVirtualizer({
    count: list.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 148,
    overscan: 4,
    enabled: shouldVirtualize,
  });

  return (
    <section className="flex h-full min-h-0 flex-col rounded-lg border border-border bg-surface-low/80 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">Agent State</h2>
          <div className="mt-1 text-xs text-on-surface-muted">Driven by the live SSE stream</div>
        </div>
        <Badge tone="muted">{list.length}</Badge>
      </div>

      <div ref={parentRef} className="min-h-0 flex-1 overflow-auto pr-1">
        {list.length === 0 && <div className="text-xs text-on-surface-muted">waiting for agent state...</div>}
        {shouldVirtualize ? (
          <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
            {virtualizer.getVirtualItems().map((virtualRow) => (
              <div
                key={virtualRow.key}
                className="absolute left-0 top-0 w-full"
                style={{ transform: `translateY(${virtualRow.start}px)` }}
              >
                <div className="pb-3">
                  <AgentCard item={list[virtualRow.index]} onOpenDossier={onOpenDossier} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {list.map((item) => (
              <AgentCard key={item.id} item={item} onOpenDossier={onOpenDossier} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
