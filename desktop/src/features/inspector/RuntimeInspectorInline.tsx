import { SquareTerminal, RefreshCcw } from 'lucide-react';
import { useRuntimeInspector } from '@/api/settings.queries';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { RuntimeInspectorView } from '@/features/runtime-inspector/RuntimeInspectorView';

type RuntimeInspectorInlineProps = {
  onOpenInspector: () => void;
};

export function RuntimeInspectorInline({ onOpenInspector }: RuntimeInspectorInlineProps) {
  const runtimeInspector = useRuntimeInspector();

  return (
    <section className="space-y-4 rounded-lg border border-border bg-surface-low/80 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Runtime Inspector</h3>
          <div className="mt-1 text-xs text-on-surface-muted">Agent state.db tabloları, son eventler ve lock içerikleri.</div>
        </div>
        <Badge tone="muted">{runtimeInspector.data?.items.length ?? 0}</Badge>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onOpenInspector}>
          <SquareTerminal size={12} />
          Open inspector
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => void runtimeInspector.refetch()}>
          <RefreshCcw size={12} />
          Refresh
        </Button>
      </div>

      <div className="max-h-[72vh] overflow-auto">
        <RuntimeInspectorView data={runtimeInspector.data} isLoading={runtimeInspector.isLoading} compact />
      </div>
    </section>
  );
}
