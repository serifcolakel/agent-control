import { useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Badge } from '@/components/ui/badge';
import { useAgentsStore, selectAgentItems } from '@/stores/agents.store';
import { AgentCard } from '@/features/dashboard/AgentCard';

type AgentStateListProps = {
  onOpenDossier: (agentId: string) => void;
};

export function AgentStateList({ onOpenDossier }: AgentStateListProps) {
  const parentRef = useRef<HTMLDivElement | null>(null);
  const list = useAgentsStore(selectAgentItems);
  const shouldVirtualize = list.length > 20;

  const virtualizer = useVirtualizer({
    count: list.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 176,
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
                  <AgentCard item={list[virtualRow.index]} index={virtualRow.index} onOpenDossier={onOpenDossier} />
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
