import { useEffect, useMemo, useRef, useState } from 'react';
import { BehaviorSubject } from 'rxjs';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { StateItem } from '@/types/api';
import { Input } from '@/components/ui/input';
import { ToggleGroup } from '@/components/ui/toggle-group';
import { Badge } from '@/components/ui/badge';
import { useObservableState } from '@/hooks/use-observable-state';
import {
  classifyLogRow,
  createFilteredLogRows,
  normalizeLogLine,
  type LogCategory,
  type LogRow,
} from '@/streams/log-filter.pipeline';
import { cn } from '@/lib/utils';

type EventLogProps = {
  liveStates: StateItem[];
};

function buildRows(liveStates: StateItem[]): LogRow[] {
  const seen = new Set<string>();
  const now = new Date().toTimeString().slice(0, 8);
  const rows: LogRow[] = [];

  for (const item of liveStates) {
    for (const raw of item.logs.slice(-25)) {
      const normalized = normalizeLogLine(raw);
      if (!normalized) continue;
      const key = `${item.id}::${normalized}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const classified = classifyLogRow(normalized);
      rows.push({
        id: key,
        agentId: item.id,
        category: classified.category,
        label: classified.label,
        message: normalized,
        timestamp: now,
      });
    }
  }

  return rows.slice(-180);
}

export function EventLog({ liveStates }: EventLogProps) {
  const [filter, setFilter] = useState<LogCategory>('all');
  const [search, setSearch] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const rows = useMemo(() => buildRows(liveStates), [liveStates]);
  const rows$ = useMemo(() => new BehaviorSubject<LogRow[]>(rows), []);
  const filter$ = useMemo(() => new BehaviorSubject<LogCategory>('all'), []);
  const search$ = useMemo(() => new BehaviorSubject(''), []);

  useEffect(() => {
    rows$.next(rows);
  }, [rows, rows$]);

  useEffect(() => {
    filter$.next(filter);
  }, [filter, filter$]);

  useEffect(() => {
    search$.next(search);
  }, [search, search$]);

  const filteredRows$ = useMemo(() => createFilteredLogRows(rows$, filter$, search$), [filter$, rows$, search$]);
  const filteredRows = useObservableState(filteredRows$, rows);

  const virtualizer = useVirtualizer({
    count: filteredRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 38,
    overscan: 10,
  });

  return (
    <section className="flex min-h-0 flex-1 flex-col rounded-lg border border-border bg-surface-low/80 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">Event Log</h2>
          <div className="mt-1 text-xs text-on-surface-muted">{filteredRows.length} rows</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            value={filter}
            onValueChange={setFilter}
            options={[
              { value: 'all', label: 'ALL' },
              { value: 'pre', label: 'PRE' },
              { value: 'post', label: 'POST' },
              { value: 'agent', label: 'AGENT' },
            ]}
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="filter logs..."
            className="w-[220px]"
          />
        </div>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto pr-1">
        {filteredRows.length === 0 && <div className="text-xs text-on-surface-muted">no events match current filter</div>}
        <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const row = filteredRows[virtualRow.index];
            return (
              <div
                key={row.id}
                className="absolute left-0 top-0 w-full"
                style={{ transform: `translateY(${virtualRow.start}px)` }}
              >
                <div className="pb-2">
                  <article className="flex items-start gap-3 rounded-md border border-border bg-surface-high/70 px-3 py-2 font-mono text-[11px] leading-relaxed text-on-surface-soft">
                    <span className="w-[60px] shrink-0 text-on-surface-muted">{row.timestamp}</span>
                    <Badge
                      tone={row.category === 'pre' ? 'default' : row.category === 'post' ? 'outline' : 'muted'}
                      className={cn('shrink-0', row.category === 'pre' && 'bg-warning/10 text-warning', row.category === 'post' && 'bg-success/10 text-success')}
                    >
                      {row.label}
                    </Badge>
                    <span className="shrink-0 text-primary">@{row.agentId}</span>
                    <span className="min-w-0 flex-1 break-words">{row.message}</span>
                  </article>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
