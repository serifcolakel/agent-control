import { FilterPill } from '@/components/ui/FilterPill';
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
          <FilterPill
            key={filter.value}
            onClick={() => onValueChange(filter.value)}
            active={active}
            tone={filter.value === 'pre' ? 'gold' : filter.value === 'post' ? 'green' : filter.value === 'agent' ? 'blue' : 'cyan'}
          >
            {filter.label}
          </FilterPill>
        );
      })}
    </div>
  );
}
