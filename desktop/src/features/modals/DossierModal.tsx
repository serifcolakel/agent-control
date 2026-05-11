import { useEffect, useMemo, useState } from 'react';
import { Bot, UserRound } from 'lucide-react';
import { useAgentAction } from '@/api/agents.mutations';
import { useRuntimeInspector } from '@/api/settings.queries';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DossierFooter, type DossierAction } from '@/features/dossier/DossierFooter';
import { LiveTerminalFeed } from '@/features/dossier/LiveTerminalFeed';
import { OperationTimeline } from '@/features/dossier/OperationTimeline';
import { StatsGrid } from '@/features/dossier/StatsGrid';
import { useObservableState } from '@/hooks/use-observable-state';
import { agentStates$ } from '@/streams/sse.stream';

type DossierModalProps = {
  open: boolean;
  agentId: string;
  onOpenChange: (open: boolean) => void;
};

type BadgeTone = 'default' | 'muted' | 'outline';

function statusTone(status: string | undefined, active: boolean | undefined): BadgeTone {
  const normalized = status?.trim().toLowerCase() ?? '';

  if (!active || normalized === 'offline') return 'muted';
  if (normalized === 'blocked' || normalized === 'error') return 'outline';
  return 'default';
}

export function DossierModal({ open, agentId, onOpenChange }: DossierModalProps) {
  const snapshot = useObservableState(agentStates$, {
    connection: 'connecting',
    items: [],
    errorText: null,
  });
  const runtimeInspector = useRuntimeInspector(open && agentId.length > 0);
  const actionMutation = useAgentAction();
  const [pendingAction, setPendingAction] = useState<DossierAction | null>(null);
  const [feedback, setFeedback] = useState('');

  const agent = useMemo(
    () => snapshot.items.find((entry) => entry.id === agentId) ?? null,
    [agentId, snapshot.items],
  );
  const runtimeItem = useMemo(
    () => runtimeInspector.data?.items.find((entry) => entry.id === agentId) ?? null,
    [agentId, runtimeInspector.data?.items],
  );

  useEffect(() => {
    if (!open) {
      setPendingAction(null);
      setFeedback('');
    }
  }, [open]);

  const handleAction = async (action: DossierAction) => {
    if (!agentId || actionMutation.isPending) return;
    if (action === 'clear_agent_runtime') {
      const confirmed = window.confirm(
        `Clear runtime files under data/agents/${agentId}? This removes state DB, logs, locks, and task cache for that agent.`,
      );
      if (!confirmed) return;
    }
    const payload =
      action === 'clear_cooldown' && agent?.task_id
        ? { task_id: agent.task_id }
        : undefined;

    setPendingAction(action);
    setFeedback('');

    try {
      await actionMutation.mutateAsync({
        id: agentId,
        action,
        payload,
      });
      setFeedback(`${action.replace(/_/g, ' ').toUpperCase()} sent`);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : String(error));
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="!w-[min(94vw,92rem)] !max-w-none !grid-rows-[auto_minmax(0,1fr)]">
        <DialogHeader className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-border bg-surface-high text-3xl shadow-[0_0_24px_hsl(187_100%_75%_/_0.08)]">
                {agent?.emoji ?? '🤖'}
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-xl">
                  {agent?.id || 'Agent Dossier'}
                </DialogTitle>
                <DialogDescription className="mt-1">
                  <span className="inline-flex items-center gap-2">
                    <UserRound size={12} />
                    {agent?.role ?? 'Live agent detail'}
                  </span>
                  <span className="mx-2 text-on-surface-muted">·</span>
                  <span>{agent?.room ?? 'Room ?'}</span>
                </DialogDescription>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Badge tone={statusTone(agent?.status, agent?.active)}>
                    {agent?.status ?? 'Unknown'}
                  </Badge>
                  {agent?.task_id && <Badge tone="outline">{agent.task_id}</Badge>}
                  {runtimeInspector.isLoading && <Badge tone="muted">Loading runtime...</Badge>}
                </div>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="muted">{snapshot.items.length} agents</Badge>
            <Badge tone={agent?.active ? 'default' : 'outline'}>
              {agent?.active ? 'ACTIVE' : 'HALTED'}
            </Badge>
            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface-high text-xl">
              <Bot size={16} className="text-primary" />
            </div>
          </div>
        </DialogHeader>

        <DialogBody className="space-y-4 pt-4">
          <StatsGrid agent={agent} runtimeItem={runtimeItem} isLoading={runtimeInspector.isLoading} />

          <div className="grid min-h-0 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
            <OperationTimeline
              history={agent?.history ?? []}
              activeTaskId={agent?.task_id ?? null}
              activeTaskLabel={agent?.task ?? 'Awaiting next directive'}
            />
            <LiveTerminalFeed logs={agent?.logs ?? []} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
              {feedback || runtimeInspector.data?.error || snapshot.errorText || 'Actions are routed through the desktop command layer.'}
            </div>

            <DossierFooter
              agentId={agentId}
              taskId={agent?.task_id ?? null}
              onAction={handleAction}
              isPending={actionMutation.isPending}
              pendingAction={pendingAction}
            />
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
