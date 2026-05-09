import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Check, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { PromptSuggestion } from '@/stores/prompt.store';

type SuggestionPanelProps = {
  suggestions: PromptSuggestion[];
  selectedIndex: number;
  suggestionName: string;
  suggestionText: string;
  model: string;
  improveInstruction: string;
  isImproving: boolean;
  onSelectSuggestion: (index: number) => void;
  onSuggestionNameChange: (value: string) => void;
  onSuggestionTextChange: (value: string) => void;
  onModelChange: (value: string) => void;
  onImproveInstructionChange: (value: string) => void;
  onNewSuggestion: () => void;
  onSaveSuggestion: () => void;
  onDeleteSuggestion: () => void;
  onImprove: () => void;
};

export function SuggestionPanel({
  suggestions,
  selectedIndex,
  suggestionName,
  suggestionText,
  model,
  improveInstruction,
  isImproving,
  onSelectSuggestion,
  onSuggestionNameChange,
  onSuggestionTextChange,
  onModelChange,
  onImproveInstructionChange,
  onNewSuggestion,
  onSaveSuggestion,
  onDeleteSuggestion,
  onImprove,
}: SuggestionPanelProps) {
  return (
    <section className="flex min-h-0 flex-col gap-4 overflow-auto rounded-lg border border-border bg-surface-low/80 p-4 pr-2">
      <div>
        <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Suggestions + Improve</h3>
        <div className="mt-1 text-xs text-on-surface-muted">Editable suggestions and persisted improve instruction.</div>
      </div>

      <div className="space-y-2">
        <label className="block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Suggestion</label>
        <Select value={String(selectedIndex)} onValueChange={(value) => onSelectSuggestion(Number(value))}>
          <SelectTrigger>
            <SelectValue placeholder="Select suggestion" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {suggestions.map((item, index) => (
                <SelectItem key={`${item.name}-${index}`} value={String(index)}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>

        <Input value={suggestionName} onChange={(event) => onSuggestionNameChange(event.target.value)} placeholder="Suggestion name" />
        <Textarea className="min-h-24" value={suggestionText} onChange={(event) => onSuggestionTextChange(event.target.value)} placeholder="Suggestion text" />

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onNewSuggestion}>
            <Plus size={12} /> New
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={onSaveSuggestion}>
            <Check size={12} /> Save item
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={onDeleteSuggestion} disabled={suggestions.length <= 1}>
            <Trash2 size={12} /> Delete
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <label className="block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">OpenRouter Model</label>
        <Input value={model} onChange={(event) => onModelChange(event.target.value)} />
      </div>

      <div className="space-y-2">
        <label className="block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Improve instruction</label>
        <Textarea
          className="min-h-24"
          value={improveInstruction}
          onChange={(event) => onImproveInstructionChange(event.target.value)}
          placeholder="Improve the following system/developer prompt for autonomous coding agents..."
        />
      </div>

      <Button type="button" className="w-full" onClick={onImprove} disabled={isImproving}>
        <Sparkles size={12} /> {isImproving ? 'Improving...' : 'Improve with AI'}
      </Button>
    </section>
  );
}
