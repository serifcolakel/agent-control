import { AlertTriangle, Database, FileClock, LockKeyhole, Table2 } from 'lucide-react';
import type { RuntimeInspectorResponse } from '@/types/api';
import { Badge } from '@/components/ui/badge';
import { InspectorEvents } from '@/features/inspector/InspectorEvents';
import { InspectorTableCounts } from '@/features/inspector/InspectorTableCounts';

type InspectorItem = RuntimeInspectorResponse['items'][number];

type InspectorCardProps = {
  item: InspectorItem;
  compact?: boolean;
};

export function InspectorCard({ item, compact = false }: InspectorCardProps) {
  const tables = item.db?.tables ?? {};
  const lastEvents = item.db?.last_events ?? [];
  const lockExists = Boolean(item.lock?.exists);
  const lockContent = item.lock?.content?.trim() ?? '';

  return (
    <article className="rounded-lg border border-border bg-surface-high/70 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-mono text-xs uppercase tracking-[0.16em] text-on-surface">
            {item.id ?? 'unknown-agent'}
          </div>
          <div className="mt-1 font-mono text-[10px] text-on-surface-muted">
            {item.db_path ?? 'no-db-path'}
          </div>
          <div className="mt-1 font-mono text-[10px] text-on-surface-muted">
            {item.lock_path ?? 'no-lock-path'}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Badge tone={item.db?.exists ? 'default' : 'outline'}>
            {item.db?.exists ? 'DB OK' : 'DB MISS'}
          </Badge>
          <Badge tone={lockExists ? 'default' : 'outline'}>
            {lockExists ? 'LOCK' : 'UNLOCKED'}
          </Badge>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
        <div className="flex items-center gap-1 rounded border border-border bg-surface-low px-2 py-1">
          <Database size={11} />
          db
        </div>
        <div className="flex items-center gap-1 rounded border border-border bg-surface-low px-2 py-1">
          <LockKeyhole size={11} />
          {lockExists ? 'lock present' : 'no lock'}
        </div>
        <div className="flex items-center gap-1 rounded border border-border bg-surface-low px-2 py-1">
          <FileClock size={11} />
          {lastEvents[0]?.created_at?.slice(0, 19) ?? 'no recent event'}
        </div>
        <div className="flex items-center gap-1 rounded border border-border bg-surface-low px-2 py-1">
          <Table2 size={11} />
          {Object.keys(tables).length} tables
        </div>
      </div>

      {item.db?.error && (
        <div className="mt-4 flex items-start gap-2 rounded border border-destructive/30 bg-destructive/10 p-2 text-[10px] text-destructive">
          <AlertTriangle size={12} className="shrink-0" />
          <span>{item.db.error}</span>
        </div>
      )}

      <div className="mt-4 space-y-3">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
            Table Counts
          </div>
          <div className="mt-2">
            <InspectorTableCounts tables={tables} compact={compact} />
          </div>
        </div>

        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
            Last Events
          </div>
          <div className="mt-2">
            <InspectorEvents events={lastEvents} compact={compact} />
          </div>
        </div>

        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
            Lock Content
          </div>
          <div className="mt-2 rounded-md border border-border bg-surface-low/80 p-2 font-mono text-[10px] leading-5 text-on-surface-soft">
            {lockExists
              ? lockContent || 'No lock content'
              : 'No lock file'}
          </div>
        </div>
      </div>
    </article>
  );
}
