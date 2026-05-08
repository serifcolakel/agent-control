import { Activity, History, TerminalSquare, UserRound } from 'lucide-react';
import { agentStates$ } from '@/streams/sse.stream';
import { useObservableState } from '@/hooks/use-observable-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

type DossierDialogProps = {
  open: boolean;
  agentId: string;
  onOpenChange: (open: boolean) => void;
};

export function DossierDialog({ open, agentId, onOpenChange }: DossierDialogProps) {
  const snapshot = useObservableState(agentStates$, {
    connection: 'connecting',
    items: [],
    errorText: null,
  });
  const item = snapshot.items.find((entry) => entry.id === agentId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <DialogTitle>Dossier</DialogTitle>
            <DialogDescription>{item?.id || agentId || 'Agent not selected'}</DialogDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="default">{item?.status ?? 'Unknown'}</Badge>
            <Badge tone="outline">{item?.room ?? 'Room ?'}</Badge>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <article className="rounded-lg border border-border bg-surface-low/80 p-3">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-on-surface-muted"><UserRound size={12} /> Agent</div>
            <div className="mt-2 font-mono text-xs text-on-surface">{item?.id ?? agentId}</div>
          </article>
          <article className="rounded-lg border border-border bg-surface-low/80 p-3">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-on-surface-muted"><Activity size={12} /> Activity</div>
            <div className="mt-2 font-mono text-xs text-on-surface">{item?.task || 'Awaiting next directive'}</div>
          </article>
          <article className="rounded-lg border border-border bg-surface-low/80 p-3">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-on-surface-muted"><History size={12} /> History</div>
            <div className="mt-2 font-mono text-xs text-on-surface">{item?.history.length ?? 0}</div>
          </article>
          <article className="rounded-lg border border-border bg-surface-low/80 p-3">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-on-surface-muted"><TerminalSquare size={12} /> Terminal</div>
            <div className="mt-2 font-mono text-xs text-on-surface">{item?.logs.length ?? 0}</div>
          </article>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <section className="rounded-lg border border-border bg-surface-low/80 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Operation Timeline</h3>
              <Badge tone="muted">{item?.task_id ?? 'no task'}</Badge>
            </div>
            <div className="space-y-2">
              {(item?.history ?? []).length ? (
                item!.history.map((entry, index) => (
                  <div key={`${agentId}-history-${index}`} className="rounded-md border border-border bg-surface-high/70 px-3 py-2 text-xs text-on-surface-soft">
                    <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-primary">completed</div>
                    <div className="mt-1 break-all">{entry}</div>
                  </div>
                ))
              ) : (
                <div className="text-xs text-on-surface-muted">No completed tasks logged.</div>
              )}
            </div>
          </section>

          <section className="rounded-lg border border-border bg-surface-low/80 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Terminal Feed</h3>
              <Badge tone="muted">{item?.logs.length ?? 0}</Badge>
            </div>
            <div className="max-h-[52vh] space-y-2 overflow-auto rounded border border-border bg-surface-high/70 p-3">
              {(item?.logs ?? []).length ? (
                item!.logs.map((line, index) => (
                  <div key={`${agentId}-log-${index}`} className="border-b border-border/50 pb-2 text-[11px] leading-5 text-on-surface-soft last:border-b-0">
                    {line}
                  </div>
                ))
              ) : (
                <div className="text-xs text-on-surface-muted">No terminal feed available.</div>
              )}
            </div>
          </section>
        </div>

        <div className="mt-4 flex justify-end">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
