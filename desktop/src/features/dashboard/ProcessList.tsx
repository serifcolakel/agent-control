import { Bot, Cpu, Sparkles, TerminalSquare } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { SystemProcess } from '@/types/system';

type ProcessListProps = {
  processes: SystemProcess[];
  opencodeActive: boolean;
  isLoading?: boolean;
};

const processIcons: Record<string, typeof Bot> = {
  OpenCode: Bot,
  Codex: TerminalSquare,
  Claude: Sparkles,
  Gemini: Cpu,
};

function activeLabel(process: SystemProcess) {
  return process.active ? 'ACTIVE' : 'IDLE';
}

export function ProcessList({ processes, opencodeActive, isLoading }: ProcessListProps) {
  return (
    <section className="rounded-lg border border-border bg-surface-low/80 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">Agent Processes</h3>
          <span
            className={cn(
              'inline-flex h-2.5 w-2.5 rounded-full border border-border transition-shadow',
              opencodeActive ? 'bg-primary shadow-[0_0_10px_hsl(var(--primary)_/_0.75)]' : 'bg-on-surface-muted/50',
            )}
          />
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">OpenCode</span>
        </div>
        <Badge tone="muted">{processes.length}</Badge>
      </div>

      <div className="space-y-2">
        {isLoading && <div className="text-xs text-on-surface-muted">scanning agent cli processes...</div>}
        {!isLoading && processes.length === 0 && <div className="text-xs text-on-surface-muted">no agent cli processes found</div>}

        {processes.map((process) => {
          const Icon = processIcons[process.kind] ?? Bot;

          return (
            <article key={`${process.kind}-${process.pid ?? process.command}`} className="flex items-start justify-between gap-3 rounded-md border border-border bg-surface-high/70 p-3">
              <div className="flex min-w-0 gap-3">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-surface-low text-primary">
                  <Icon size={13} />
                </span>
                <div className="min-w-0">
                  <div className="font-mono text-xs uppercase tracking-[0.16em] text-on-surface">{process.name}</div>
                  <div className="mt-1 max-w-full truncate font-mono text-[10px] text-on-surface-muted">{process.command}</div>
                  <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-on-surface-soft">
                    PID {process.pid ?? '—'} · CPU {process.cpu_pct.toFixed(1)}% · MEM {process.mem_pct.toFixed(1)}%
                  </div>
                </div>
              </div>

              <Badge tone={process.active ? 'default' : 'outline'} className="shrink-0">
                {activeLabel(process)}
              </Badge>
            </article>
          );
        })}
      </div>
    </section>
  );
}
