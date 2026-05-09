import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type MonitorBarProps = {
  icon: ReactNode;
  label: string;
  detail: string;
  percent: number;
  barClassName?: string;
};

function clampPercent(value: number) {
  return Math.max(0, Math.min(100, value));
}

export function MonitorBar({ icon, label, detail, percent, barClassName }: MonitorBarProps) {
  const safePercent = clampPercent(percent);

  return (
    <div className="space-y-2 rounded-md border border-border bg-surface-high/70 p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-surface-low text-primary">
            {icon}
          </span>
          <div className="min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">{label}</div>
            <div className="truncate text-[11px] text-on-surface-soft">{detail}</div>
          </div>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
          {safePercent.toFixed(0)}%
        </span>
      </div>

      <div className="h-2 overflow-hidden rounded-full bg-surface">
        <div
          className={cn('h-full rounded-full transition-[width] duration-500 ease-out', barClassName)}
          style={{ width: `${safePercent}%` }}
        />
      </div>
    </div>
  );
}
