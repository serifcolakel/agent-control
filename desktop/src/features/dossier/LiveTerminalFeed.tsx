import { useEffect, useMemo, useRef } from 'react';
import { cn } from '@/lib/utils';

type FeedLevel = 'error' | 'warn' | 'task' | 'ok' | 'info';

type FeedRow = {
  level: FeedLevel;
  label: string;
};

function classifyLog(line: string): FeedRow {
  const normalized = line.toLowerCase();

  if (normalized.includes('error') || normalized.includes('fail')) {
    return { level: 'error', label: 'WARN' };
  }

  if (normalized.includes('warn') || normalized.includes('blocked')) {
    return { level: 'warn', label: 'WARN' };
  }

  if (normalized.includes('processing') || normalized.includes('task') || normalized.includes('running')) {
    return { level: 'task', label: 'TASK' };
  }

  if (normalized.includes('complet') || normalized.includes('success') || normalized.includes('ok')) {
    return { level: 'ok', label: 'OK' };
  }

  return { level: 'info', label: 'LOG' };
}

type LiveTerminalFeedProps = {
  logs: string[];
};

const levelClass: Record<FeedLevel, string> = {
  error: 'border-destructive/20 bg-destructive/10 text-destructive',
  warn: 'border-warning/20 bg-warning/10 text-warning',
  task: 'border-primary/20 bg-primary/10 text-primary',
  ok: 'border-success/20 bg-success/10 text-success',
  info: 'border-border bg-surface-low text-on-surface-muted',
};

export function LiveTerminalFeed({ logs }: LiveTerminalFeedProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const rows = useMemo(
    () =>
      logs.map((line, index) => ({
        index,
        line,
        ...classifyLog(line),
      })),
    [logs],
  );

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [rows]);

  return (
    <section className="flex max-h-[42vh] min-h-0 flex-col rounded-lg border border-border bg-surface-low/80 p-4">
      <div>
        <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Live Terminal Feed</h3>
        <div className="mt-1 text-xs text-on-surface-muted">Color-coded logs streamed from the selected node.</div>
      </div>

      <div ref={scrollRef} className="mt-3 min-h-0 flex-1 overflow-auto pr-1">
        {rows.length === 0 && <div className="text-xs text-on-surface-muted">No terminal feed available.</div>}

        <div className="space-y-2 font-mono text-[11px] leading-5">
          {rows.map((row) => (
            <div key={`${row.index}-${row.level}`} className="flex items-start gap-2">
              <span className="shrink-0 text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">[{String(row.index + 1).padStart(3, '0')}]</span>
              <span
                className={cn(
                  'min-w-[42px] shrink-0 rounded border px-2 py-0.5 text-center text-[10px] uppercase tracking-[0.16em]',
                  levelClass[row.level],
                )}
              >
                {row.label}
              </span>
              <span className="min-w-0 flex-1 break-words text-on-surface-soft">{row.line}</span>
            </div>
          ))}
        </div>

        <div className="mt-3 font-mono text-primary">_</div>
      </div>
    </section>
  );
}
