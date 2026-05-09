import { Activity, Hash, ShieldCheck, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { RuntimeInspectorResponse, StateItem } from '@/types/api';

type RuntimeInspectorItem = RuntimeInspectorResponse['items'][number] | null;
type BadgeTone = 'default' | 'muted' | 'outline';

type StatsGridProps = {
  agent: StateItem | null;
  runtimeItem: RuntimeInspectorItem;
  isLoading?: boolean;
};

function statusTone(agent: StateItem | null): BadgeTone {
  const status = agent?.status.trim().toLowerCase() ?? '';

  if (!agent?.active || status === 'offline') return 'muted';
  if (status === 'blocked' || status === 'error') return 'outline';
  return 'default';
}

export function StatsGrid({ agent, runtimeItem, isLoading = false }: StatsGridProps) {
  const tasksCompleted = agent?.history.length ?? 0;
  const currentStatus = agent?.status ?? 'Unknown';
  const nodeState = agent?.active ? 'ACTIVE' : 'HALTED';

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <article className="rounded-lg border border-border bg-surface-high/70 p-4">
        <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
          <Hash size={12} />
          Tasks Completed
        </div>
        <div className="mt-3 font-display text-2xl text-on-surface">{tasksCompleted}</div>
        <div className="mt-1 text-[11px] text-on-surface-muted">History entries logged for this agent.</div>
      </article>

      <article className="rounded-lg border border-border bg-surface-high/70 p-4">
        <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
          <Activity size={12} />
          Current Status
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge tone={statusTone(agent)} className={cn('text-[10px]')}>
            {currentStatus.toUpperCase()}
          </Badge>
          {agent?.room && <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">{agent.room}</span>}
        </div>
        <div className="mt-2 text-[11px] text-on-surface-muted">
          {agent?.task || 'Awaiting next directive'}
        </div>
      </article>

      <article className="rounded-lg border border-border bg-surface-high/70 p-4">
        <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
          <ShieldCheck size={12} />
          Node State
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge tone={agent?.active ? 'default' : 'muted'}>{nodeState}</Badge>
          {runtimeItem?.db?.exists !== undefined && (
            <Badge tone={runtimeItem.db.exists ? 'default' : 'outline'}>{runtimeItem.db.exists ? 'DB OK' : 'DB MISS'}</Badge>
          )}
          {runtimeItem?.lock?.exists !== undefined && (
            <Badge tone={runtimeItem.lock.exists ? 'default' : 'outline'}>{runtimeItem.lock.exists ? 'LOCKED' : 'UNLOCKED'}</Badge>
          )}
          {isLoading && <Badge tone="muted">loading...</Badge>}
        </div>
        <div className="mt-2 flex items-center gap-2 text-[11px] text-on-surface-muted">
          <Sparkles size={11} />
          {runtimeItem?.id ?? agent?.id ?? 'runtime item not loaded'}
        </div>
      </article>
    </div>
  );
}
