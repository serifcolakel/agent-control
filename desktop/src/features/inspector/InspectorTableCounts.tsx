import { cn } from '@/lib/utils';

const TABLE_ORDER = ['runs', 'handoffs', 'cooldowns', 'agent_events', 'kv_store'] as const;

type InspectorTableCountsProps = {
  tables: Record<string, number | null | undefined>;
  compact?: boolean;
};

function formatCount(value: number | null | undefined) {
  return value ?? '-';
}

export function InspectorTableCounts({ tables, compact = false }: InspectorTableCountsProps) {
  const keys = [
    ...TABLE_ORDER,
    ...Object.keys(tables)
      .filter((key) => !TABLE_ORDER.includes(key as (typeof TABLE_ORDER)[number]))
      .sort((left, right) => left.localeCompare(right)),
  ];

  return (
    <div
      className={cn(
        'grid gap-2',
        compact ? 'grid-cols-2' : 'grid-cols-2 xl:grid-cols-3',
      )}
    >
      {keys.map((key) => (
        <div
          key={key}
          className="rounded-md border border-border bg-surface-low px-3 py-2"
        >
          <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
            {key}
          </div>
          <div className="mt-1 font-mono text-lg text-primary">
            {formatCount(tables[key])}
          </div>
        </div>
      ))}
    </div>
  );
}
