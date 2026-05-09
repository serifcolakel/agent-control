import { Clock3, CircleDot, Dot } from 'lucide-react';
import { cn } from '@/lib/utils';

type OperationTimelineProps = {
  history: string[];
  activeTaskId: string | null;
  activeTaskLabel: string;
};

export function OperationTimeline({ history, activeTaskId, activeTaskLabel }: OperationTimelineProps) {
  const items = [
    ...history.map((entry) => ({
      id: entry,
      label: entry,
      state: 'completed' as const,
    })),
    ...(activeTaskId
      ? [
          {
            id: activeTaskId,
            label: activeTaskLabel || activeTaskId,
            state: 'active' as const,
          },
        ]
      : []),
  ];

  return (
    <section className="flex max-h-[42vh] min-h-0 flex-col rounded-lg border border-border bg-surface-low/80 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Operation Timeline</h3>
          <div className="mt-1 text-xs text-on-surface-muted">History items with the active task pinned last.</div>
        </div>
        <Clock3 size={14} className="text-on-surface-muted" />
      </div>

      <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-auto pr-1">
        {items.length === 0 && <div className="text-xs text-on-surface-muted">No completed tasks logged.</div>}

        {items.map((entry) => {
          const isActive = entry.state === 'active';

          return (
            <article
              key={`${entry.state}-${entry.id}`}
              className={cn(
                'flex items-start gap-3 rounded-md border px-3 py-2 text-xs',
                isActive ? 'border-warning/30 bg-warning/10' : 'border-border bg-surface-high/70',
              )}
            >
              <div className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-surface-low">
                {isActive ? <CircleDot size={12} className="text-warning" /> : <Dot size={18} className="text-primary" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
                  {isActive ? 'In Progress' : 'Completed'}
                </div>
                <div className={cn('mt-1 break-all font-mono text-[11px] leading-5', isActive ? 'text-warning' : 'text-on-surface-soft')}>
                  {entry.label}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
