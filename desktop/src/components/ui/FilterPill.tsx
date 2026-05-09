import type { ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const filterPillVariants = cva(
  'inline-flex items-center justify-center rounded px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.18em] transition',
  {
    variants: {
      active: {
        true: '',
        false: 'border border-border bg-surface-high text-on-surface-muted hover:bg-surface-low hover:text-on-surface',
      },
      tone: {
        cyan: 'data-[active=true]:bg-primary/15 data-[active=true]:text-primary data-[active=true]:shadow-[0_0_16px_hsl(187_100%_75%_/_0.2)]',
        gold: 'data-[active=true]:bg-warning/15 data-[active=true]:text-warning data-[active=true]:shadow-[0_0_16px_hsl(50_100%_52%_/_0.16)]',
        green: 'data-[active=true]:bg-success/15 data-[active=true]:text-success data-[active=true]:shadow-[0_0_16px_hsl(160_84%_39%_/_0.16)]',
        blue: 'data-[active=true]:bg-info/15 data-[active=true]:text-info data-[active=true]:shadow-[0_0_16px_hsl(187_100%_75%_/_0.16)]',
      },
    },
    defaultVariants: {
      active: false,
      tone: 'cyan',
    },
  },
);

export type FilterPillProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof filterPillVariants> & {
    active?: boolean;
  };

export function FilterPill({ className, active = false, tone, type = 'button', ...props }: FilterPillProps) {
  return (
    <button
      type={type}
      data-active={active}
      aria-pressed={active}
      className={cn(filterPillVariants({ active, tone }), className)}
      {...props}
    />
  );
}
