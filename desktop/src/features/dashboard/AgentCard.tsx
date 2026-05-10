import { Bot, FileText, History, LockKeyhole, SignalHigh, Sparkles } from 'lucide-react';
import type { StateItem } from '@/types/api';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { AgentAvatar } from '@/features/dashboard/AgentAvatar';
import { getAgentStateTheme } from '@/features/viewport/three/state-theme';

type AgentCardProps = {
  item: StateItem;
  index?: number;
  onOpenDossier: (agentId: string) => void;
};

function StateIconRow({ active }: { active: boolean }) {
  return (
    <div className="flex items-center gap-2 text-on-surface-muted">
      <Bot size={12} className={cn(active && 'text-primary')} />
      <SignalHigh size={11} className={cn(active ? 'text-success' : 'text-on-surface-muted')} />
      <FileText size={11} />
      <History size={11} />
      <LockKeyhole size={11} />
      <Sparkles size={11} className={cn(active && 'text-primary')} />
    </div>
  );
}

function statusLabel(item: StateItem) {
  const normalized = item.status.trim().toLowerCase();

  if (!item.active || normalized === 'offline') return 'OFFLINE';
  if (normalized === 'working' || normalized === 'executing') return 'WORKING';
  if (normalized === 'ready') return 'READY';
  if (normalized === 'blocked') return 'BLOCKED';
  if (normalized === 'error') return 'ERROR';
  if (normalized === 'idle') return 'IDLE';
  if (normalized === 'standby') return 'STANDBY';
  return item.status.trim().toUpperCase();
}

export function AgentCard({ item, index, onOpenDossier }: AgentCardProps) {
  const theme = getAgentStateTheme(item);
  const task = item.task || 'idle';
  const taskStyle = {
    maxHeight: '4.5em',
    overflow: 'hidden',
  };

  return (
    <button
      type="button"
      onClick={() => onOpenDossier(item.id)}
      className="group relative w-full rounded-lg border border-border bg-surface-high/75 p-3 text-left shadow-[0_8px_24px_hsl(212_50%_2%_/_0.2)] transition hover:border-primary/40 hover:bg-surface-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {typeof index === 'number' && (
        <div className="absolute right-3 top-3 font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
          D{index + 1}
        </div>
      )}

      <div className="flex items-start gap-3">
        <AgentAvatar item={item} size={42} className="shrink-0" />

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate font-mono text-xs uppercase tracking-[0.16em] text-on-surface">{item.id}</div>
              <div className="truncate text-[11px] text-on-surface-muted">{item.role ?? 'agent'}</div>
            </div>
          </div>

          <div className="mt-3 max-w-full font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-soft leading-5" style={taskStyle}>
            {task}
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2">
          <Badge tone="outline" className={cn('border', theme.badgeClassName)}>
            <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: theme.accentColor }} />
            {statusLabel(item)}
          </Badge>
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">{item.room}</span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
        <div className="rounded border border-border bg-surface-low px-2 py-1">
          <span className="text-on-surface-soft">room</span> {item.room}
        </div>
        <div className="rounded border border-border bg-surface-low px-2 py-1">
          <span className="text-on-surface-soft">task id</span> {item.task_id ?? 'none'}
        </div>
        <div className="rounded border border-border bg-surface-low px-2 py-1">
          <span className="text-on-surface-soft">history</span> {item.history.length}
        </div>
        <div className="rounded border border-border bg-surface-low px-2 py-1">
          <span className="text-on-surface-soft">logs</span> {item.logs.length}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <StateIconRow active={item.active} />
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
          {item.active ? 'refreshing' : 'paused'}
        </span>
      </div>
    </button>
  );
}
