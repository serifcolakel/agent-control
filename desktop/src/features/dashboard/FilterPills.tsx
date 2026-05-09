import { cn } from '@/lib/utils';
import type { LogCategory } from '@/streams/log-filter.pipeline';

type FilterPillsProps = {
  value: LogCategory;
  onValueChange: (value: LogCategory) => void;
};

const filters: Array<{ value: LogCategory; label: string }> = [
  { value: 'all', label: 'ALL' },
  { value: 'pre', label: 'PRE' },
  { value: 'post', label: 'POST' },
  { value: 'agent', label: 'AGENT' },
];

export function FilterPills({ value, onValueChange }: FilterPillsProps) {
  return (
    <div className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-high p-1">
      {filters.map((filter) => {
        const active = filter.value === value;

        return (
          <button
            key={filter.value}
            type="button"
            onClick={() => onValueChange(filter.value)}
            className={cn(
              'rounded px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.18em] transition',
              active
                ? 'bg-primary text-primary-foreground shadow-[0_0_16px_hsl(187_100%_75%_/_0.2)]'
                : 'text-on-surface-muted hover:bg-surface-low hover:text-on-surface',
            )}
            aria-pressed={active}
          >
            {filter.label}
          </button>
        );
      })}
    </div>
  );
}
