import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: 'default' | 'muted' | 'outline';
};

export function Badge({ className, tone = 'default', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-mono uppercase tracking-[0.18em]',
        tone === 'default' && 'border-primary/35 bg-primary/10 text-primary',
        tone === 'muted' && 'border-border bg-surface-high text-on-surface-muted',
        tone === 'outline' && 'border-border bg-transparent text-on-surface-soft',
        className,
      )}
      {...props}
    />
  );
}
