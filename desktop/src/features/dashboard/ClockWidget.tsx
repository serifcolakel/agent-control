import { useEffect, useState } from 'react';
import { Clock3 } from 'lucide-react';
import { cn } from '@/lib/utils';

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const;

export type UtcClockSnapshot = {
  time: string;
  date: string;
};

export function formatUtcClock(date: Date = new Date()): UtcClockSnapshot {
  const pad = (value: number) => String(value).padStart(2, '0');

  return {
    time: [date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()].map(pad).join(':'),
    date: `${WEEKDAYS[date.getUTCDay()]} · ${MONTHS[date.getUTCMonth()]} ${pad(date.getUTCDate())} · ${date.getUTCFullYear()}`,
  };
}

export function useUtcClock() {
  const [clock, setClock] = useState(() => formatUtcClock());

  useEffect(() => {
    const timer = window.setInterval(() => setClock(formatUtcClock()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  return clock;
}

type ClockWidgetProps = {
  className?: string;
};

export function ClockWidget({ className }: ClockWidgetProps) {
  const clock = useUtcClock();

  return (
    <section
      className={cn(
        'rounded-md border border-border bg-surface-high/75 px-3 py-2 shadow-[0_10px_30px_hsl(212_50%_2%_/_0.2)]',
        className,
      )}
    >
      <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.22em] text-on-surface-muted">
        <Clock3 size={11} />
        UTC CLOCK
      </div>
      <div className="mt-2 font-mono text-[1.6rem] leading-none text-primary animate-clock-tick tabular-nums">
        {clock.time}
      </div>
      <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-soft">
        {clock.date}
      </div>
    </section>
  );
}
