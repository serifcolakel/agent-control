import { useEffect, useMemo, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { useAgentsStore, selectAgentItems } from '@/stores/agents.store';
import { cn } from '@/lib/utils';
import { FilterPills } from '@/features/dashboard/FilterPills';
import { LogRow } from '@/features/dashboard/LogRow';
import {
  buildLogRows,
  filterLogRows,
  type LogCategory,
} from '@/streams/log-filter.pipeline';

export function EventLog() {
  const liveStates = useAgentsStore(selectAgentItems);
  const [filter, setFilter] = useState<LogCategory>('all');
  const [search, setSearch] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const rows = useMemo(() => buildLogRows(liveStates), [liveStates]);
  const filteredRows = useMemo(() => filterLogRows(rows, filter, search), [filter, rows, search]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;

    node.scrollTo({ top: node.scrollHeight });
  }, [filteredRows]);

  return (
    <section className="flex min-h-0 flex-1 flex-col rounded-lg border border-border bg-surface-low/80 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">Event Log</h2>
          <div className="mt-1 text-xs text-on-surface-muted">{filteredRows.length} rows</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FilterPills value={filter} onValueChange={setFilter} />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="filter logs..."
            className={cn('w-[220px]')}
          />
        </div>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto pr-1">
        {filteredRows.length === 0 && <div className="text-xs text-on-surface-muted">no events match current filter</div>}
        <div className="space-y-2">
          {filteredRows.map((row) => (
            <LogRow key={row.id} row={row} />
          ))}
        </div>
      </div>
    </section>
  );
}
