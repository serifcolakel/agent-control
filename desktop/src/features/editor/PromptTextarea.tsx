import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Check, CopyPlus, PencilLine, RotateCcw } from 'lucide-react';

type PromptTextareaProps = {
  value: string;
  selectedName: string;
  onChange: (value: string) => void;
  onReset: () => void;
  onInsertSuggestion: () => void;
  onReplaceSuggestion: () => void;
  onApply: () => void;
  status?: string;
};

export function PromptTextarea({
  value,
  selectedName,
  onChange,
  onReset,
  onInsertSuggestion,
  onReplaceSuggestion,
  onApply,
  status,
}: PromptTextareaProps) {
  return (
    <section className="flex min-h-0 flex-col gap-4 rounded-lg border border-border bg-surface-low/80 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Editor</h3>
          <div className="mt-1 text-xs text-on-surface-muted">Draft can be applied back into the control plane.</div>
        </div>
        <Badge tone="outline">{value.length} chars</Badge>
      </div>

      <Textarea
        className="min-h-[300px] flex-1 resize-none text-sm leading-6"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Prompt text"
      />

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onReset}>
          <RotateCcw size={12} /> Reset
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onInsertSuggestion}>
          <CopyPlus size={12} /> Insert suggestion
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onReplaceSuggestion}>
          <PencilLine size={12} /> Replace
        </Button>
        <Button type="button" size="sm" onClick={onApply}>
          <Check size={12} /> Apply
        </Button>
      </div>

      {status && <div className="rounded border border-border bg-surface-high/70 p-2 text-xs text-on-surface-muted">{status}</div>}
      <div className="rounded border border-border bg-surface-high/50 p-3 text-xs text-on-surface-muted">
        Active prompt: <span className="font-mono text-on-surface">{selectedName || 'none'}</span>
      </div>
    </section>
  );
}
