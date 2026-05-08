import { cn } from '@/lib/utils';

export type ToggleGroupOption<T extends string> = {
  value: T;
  label: string;
};

type ToggleGroupProps<T extends string> = {
  value: T;
  options: ToggleGroupOption<T>[];
  onValueChange: (value: T) => void;
  className?: string;
};

export function ToggleGroup<T extends string>({ value, options, onValueChange, className }: ToggleGroupProps<T>) {
  return (
    <div className={cn('inline-flex items-center gap-1 rounded-md border border-border bg-surface-high p-1', className)} role="radiogroup">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onValueChange(option.value)}
            className={cn(
              'rounded px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.18em] transition',
              active
                ? 'bg-primary text-primary-foreground shadow-[0_0_16px_hsl(187_100%_75%_/_0.2)]'
                : 'text-on-surface-muted hover:bg-surface-low hover:text-on-surface',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
