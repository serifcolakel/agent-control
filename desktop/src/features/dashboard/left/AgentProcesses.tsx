import { Database, FileClock, LockKeyhole, ServerCog } from 'lucide-react';
import { useRuntimeInspector } from '@/api/settings.queries';
import { Badge } from '@/components/ui/badge';

export function AgentProcesses() {
  const runtimeInspector = useRuntimeInspector();
  const items = runtimeInspector.data?.items ?? [];

  return (
    <section className="rounded-lg border border-border bg-surface-low/80 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">Agent Processes</h2>
        <Badge tone="muted">{items.length}</Badge>
      </div>

      <div className="space-y-2">
        {runtimeInspector.isLoading && <div className="text-xs text-on-surface-muted">loading inspector...</div>}
        {!runtimeInspector.isLoading && items.length === 0 && <div className="text-xs text-on-surface-muted">no runtime rows</div>}
        {items.map((item) => {
          const lastEvent = item.db.last_events.at(0);
          return (
            <article key={item.id ?? item.db_path ?? item.lock_path ?? 'runtime-item'} className="rounded-md border border-border bg-surface-high/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-xs uppercase tracking-[0.16em] text-on-surface">{item.id ?? 'unknown-agent'}</div>
                  <div className="mt-1 font-mono text-[10px] text-on-surface-muted">{item.db_path ?? 'no-db-path'}</div>
                </div>
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
                  <Badge tone={item.db.exists ? 'default' : 'outline'}>{item.db.exists ? 'DB OK' : 'DB MISS'}</Badge>
                  <Badge tone={item.lock.exists ? 'default' : 'outline'}>{item.lock.exists ? 'LOCK' : 'UNLOCKED'}</Badge>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
                <div className="flex items-center gap-1">
                  <Database size={11} />
                  tables {Object.keys(item.db.tables).length}
                </div>
                <div className="flex items-center gap-1">
                  <LockKeyhole size={11} />
                  {item.lock.exists ? 'lock present' : 'no lock'}
                </div>
                <div className="flex items-center gap-1">
                  <ServerCog size={11} />
                  events {item.db.last_events.length}
                </div>
                <div className="flex items-center gap-1">
                  <FileClock size={11} />
                  {lastEvent?.created_at ?? 'no recent event'}
                </div>
              </div>

              {item.db.error && <div className="mt-3 rounded border border-destructive/30 bg-destructive/10 p-2 font-mono text-[10px] text-destructive">{item.db.error}</div>}
            </article>
          );
        })}
      </div>
    </section>
  );
}
