import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, History, NotebookText, Orbit, PanelTop } from 'lucide-react';
import { useAgentsStore } from '@/stores/agents.store';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export function Sessions() {
  const items = useAgentsStore((state) => state.items);
  const [activeId, setActiveId] = useState(items[0]?.id ?? '');

  const sessions = useMemo(
    () =>
      items.map((item) => ({
        id: item.id,
        label: item.task_id ?? item.room,
        status: item.status,
        preview: item.task,
        historyCount: item.history.length,
        logCount: item.logs.length,
        active: item.active,
      })),
    [items],
  );

  useEffect(() => {
    if (sessions.length > 0 && !sessions.some((session) => session.id === activeId)) {
      setActiveId(sessions[0].id);
    }
  }, [activeId, sessions]);

  return (
    <section className="rounded-lg border border-border bg-surface-low/80 p-3">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">Sessions</h2>
        <Badge tone="muted">{sessions.length}</Badge>
      </div>

      <div className="space-y-1.5">
        {sessions.length === 0 && <div className="text-xs text-on-surface-muted">no sessions available</div>}
        {sessions.map((session) => {
          const selected = session.id === activeId;
          return (
            <button
              key={session.id}
              type="button"
              onClick={() => setActiveId(session.id)}
              className={cn(
                'w-full rounded-md border p-2 text-left transition',
                selected ? 'border-primary/50 bg-primary/10' : 'border-border bg-surface-high/70 hover:bg-surface-high',
              )}
            >
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface-low text-primary">
                  <Orbit size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="truncate font-mono text-xs uppercase tracking-[0.16em] text-on-surface">{session.id}</div>
                    <Badge tone={session.active ? 'default' : 'outline'}>{session.status}</Badge>
                  </div>
                  <div className="mt-1 truncate font-mono text-[10px] text-on-surface-muted">
                    {session.label || 'no task id'} · {session.preview}
                  </div>
                </div>
                <ChevronRight size={13} className={cn('text-on-surface-muted transition', selected && 'translate-x-0.5 text-primary')} />
              </div>

              <div className="mt-2 flex items-center gap-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
                <span className="inline-flex items-center gap-1">
                  <History size={11} />
                  {session.historyCount}
                </span>
                <span className="inline-flex items-center gap-1">
                  <NotebookText size={11} />
                  {session.logCount}
                </span>
                <span className="inline-flex items-center gap-1">
                  <PanelTop size={11} />
                  {selected ? 'selected' : 'click to focus'}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
