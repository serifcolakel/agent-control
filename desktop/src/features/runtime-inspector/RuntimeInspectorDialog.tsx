import { RefreshCcw } from 'lucide-react';
import { useRuntimeInspector } from '@/api/settings.queries';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { RuntimeInspectorView } from '@/features/runtime-inspector/RuntimeInspectorView';

type RuntimeInspectorDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function RuntimeInspectorDialog({ open, onOpenChange }: RuntimeInspectorDialogProps) {
  const runtimeInspector = useRuntimeInspector();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <DialogTitle>Runtime Inspector</DialogTitle>
            <DialogDescription>SQLite tabloları, son eventler ve lock içeriği.</DialogDescription>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => runtimeInspector.refetch()}>
            <RefreshCcw size={12} /> Refresh
          </Button>
        </div>

        <div className="mt-4 max-h-[72vh] overflow-auto">
          <RuntimeInspectorView data={runtimeInspector.data} isLoading={runtimeInspector.isLoading} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
