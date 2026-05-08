import { useEffect, useMemo, useState } from 'react';
import { Check, CopyPlus, PencilLine, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { usePromptLibraries } from '@/api/prompts.queries';
import { useImprovePrompt } from '@/api/prompt.mutations';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { defaultImproveInstruction, usePromptStore } from '@/stores/prompt.store';
import { cn } from '@/lib/utils';

type PromptEditorDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function PromptEditorDialog({ open, onOpenChange }: PromptEditorDialogProps) {
  const promptLibraries = usePromptLibraries();
  const libraries = promptLibraries.data?.items ?? [];
  const selectedPromptLibraryIdx = usePromptStore((state) => state.selectedPromptLibraryIdx);
  const selectedPromptSuggestionIdx = usePromptStore((state) => state.selectedPromptSuggestionIdx);
  const promptDraft = usePromptStore((state) => state.promptDraft);
  const improveInstruction = usePromptStore((state) => state.improveInstruction);
  const promptSuggestions = usePromptStore((state) => state.promptSuggestions);
  const setSelectedPromptLibraryIdx = usePromptStore((state) => state.internal_setSelectedPromptLibraryIdx);
  const setSelectedPromptSuggestionIdx = usePromptStore((state) => state.internal_setSelectedPromptSuggestionIdx);
  const setPromptDraft = usePromptStore((state) => state.internal_setPromptDraft);
  const setImproveInstruction = usePromptStore((state) => state.internal_setImproveInstruction);
  const setPromptSuggestions = usePromptStore((state) => state.internal_setPromptSuggestions);
  const improvePrompt = useImprovePrompt();
  const [suggestionName, setSuggestionName] = useState('');
  const [suggestionText, setSuggestionText] = useState('');
  const [model, setModel] = useState('openrouter/auto');
  const [status, setStatus] = useState('');

  const selectedLibrary = useMemo(() => libraries[selectedPromptLibraryIdx] ?? libraries[0], [libraries, selectedPromptLibraryIdx]);
  const currentSuggestion = promptSuggestions[selectedPromptSuggestionIdx] ?? promptSuggestions[0];

  useEffect(() => {
    if (!open) {
      improvePrompt.abortCurrent?.();
      return;
    }
    if (selectedLibrary && !promptDraft) {
      setPromptDraft(selectedLibrary.content || '');
    }
  }, [open, promptDraft, selectedLibrary, setPromptDraft]);

  useEffect(() => {
    if (!open || !selectedLibrary) return;
    if (selectedPromptLibraryIdx >= libraries.length) {
      setSelectedPromptLibraryIdx(0);
      return;
    }
    setPromptDraft(selectedLibrary.content || '');
  }, [libraries.length, open, selectedLibrary, selectedPromptLibraryIdx, setPromptDraft, setSelectedPromptLibraryIdx]);

  useEffect(() => {
    if (currentSuggestion) {
      setSuggestionName(currentSuggestion.name);
      setSuggestionText(currentSuggestion.text);
    }
  }, [currentSuggestion]);

  const applyPrompt = () => {
    setStatus('Prompt draft stored');
    onOpenChange(false);
  };

  const insertSuggestion = () => {
    const text = promptDraft ? `${promptDraft}\n\n${suggestionText || currentSuggestion?.text || ''}` : (suggestionText || currentSuggestion?.text || '');
    setPromptDraft(text);
  };

  const replaceSuggestion = () => {
    setPromptDraft(suggestionText || currentSuggestion?.text || '');
  };

  const newSuggestion = () => {
    setPromptSuggestions([...promptSuggestions, { name: `Suggestion ${promptSuggestions.length + 1}`, text: '' }]);
    setSelectedPromptSuggestionIdx(promptSuggestions.length);
  };

  const saveSuggestion = () => {
    const idx = selectedPromptSuggestionIdx;
    const next = [...promptSuggestions];
    next[idx] = {
      name: suggestionName.trim() || `Suggestion ${idx + 1}`,
      text: suggestionText,
    };
    setPromptSuggestions(next);
  };

  const deleteSuggestion = () => {
    if (promptSuggestions.length <= 1) return;
    const next = promptSuggestions.filter((_, index) => index !== selectedPromptSuggestionIdx);
    setPromptSuggestions(next);
    setSelectedPromptSuggestionIdx(Math.max(0, selectedPromptSuggestionIdx - 1));
  };

  const improve = async () => {
    if (!promptDraft.trim()) return;
    setStatus('Improving prompt...');
    try {
      const response = await improvePrompt.mutateAsync({
        prompt: promptDraft,
        model,
        improve_instruction: improveInstruction || defaultImproveInstruction,
      });
      setPromptDraft(response.improved_prompt);
      setSuggestionText(response.improved_prompt);
      setStatus(`Prompt improved with ${response.model}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-7xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <DialogTitle>Prompt Editor</DialogTitle>
            <DialogDescription>Prompt library, editable draft ve AI improve akışı.</DialogDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="muted">{libraries.length} files</Badge>
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              <Check size={12} /> Apply
            </Button>
          </div>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-[280px_minmax(0,1fr)_360px]">
          <section className="rounded-lg border border-border bg-surface-low/80 p-4">
            <div className="mb-3">
              <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Prompt Library</h3>
              <div className="mt-1 text-xs text-on-surface-muted">Radio cards driven by Zustand selection state.</div>
            </div>
            <div className="space-y-2">
              {promptLibraries.isLoading && <div className="text-xs text-on-surface-muted">loading prompt files...</div>}
              {!promptLibraries.isLoading && !libraries.length && <div className="text-xs text-on-surface-muted">No prompt files found</div>}
              {libraries.map((item, index) => {
                const selected = index === selectedPromptLibraryIdx;
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => {
                    setSelectedPromptLibraryIdx(index);
                    setPromptDraft(item.content || '');
                    }}
                    className={cn(
                      'w-full rounded-md border p-3 text-left transition',
                      selected ? 'border-primary/50 bg-primary/10' : 'border-border bg-surface-high/70 hover:bg-surface-high',
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <div className={cn('h-2.5 w-2.5 rounded-full border', selected ? 'border-primary bg-primary' : 'border-border')} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-xs uppercase tracking-[0.16em] text-on-surface">{item.name}</div>
                        <div className="mt-1 truncate font-mono text-[10px] text-on-surface-muted">{item.path}</div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-4 rounded-lg border border-border bg-surface-low/80 p-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Editor</h3>
                <div className="mt-1 text-xs text-on-surface-muted">Draft can be applied back into the control plane.</div>
              </div>
              <Badge tone="outline">{promptDraft.length} chars</Badge>
            </div>

            <Textarea
              className="min-h-[42vh] resize-none text-sm leading-6"
              value={promptDraft}
              onChange={(event) => setPromptDraft(event.target.value)}
              placeholder="Prompt text"
            />

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setPromptDraft(selectedLibrary?.content || '')}>
                <RotateCcw size={12} /> Reset
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={insertSuggestion}>
                <CopyPlus size={12} /> Insert suggestion
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={replaceSuggestion}>
                <PencilLine size={12} /> Replace
              </Button>
              <Button type="button" size="sm" onClick={applyPrompt}>
                <Check size={12} /> Apply
              </Button>
            </div>
            {status && <div className="rounded border border-border bg-surface-high/70 p-2 text-xs text-on-surface-muted">{status}</div>}
          </section>

          <section className="space-y-4 rounded-lg border border-border bg-surface-low/80 p-4">
            <div>
              <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Suggestions + Improve</h3>
              <div className="mt-1 text-xs text-on-surface-muted">Editable suggestions and persisted improve instruction.</div>
            </div>

            <div className="space-y-2">
              <label className="block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Suggestion</label>
              <select
                className="h-9 w-full rounded-md border border-input bg-surface-high px-3 py-2 font-mono text-xs text-on-surface"
                value={selectedPromptSuggestionIdx}
                onChange={(event) => {
                  const idx = Number(event.target.value);
                  setSelectedPromptSuggestionIdx(idx);
                  const suggestion = promptSuggestions[idx];
                  if (suggestion) {
                    setSuggestionName(suggestion.name);
                    setSuggestionText(suggestion.text);
                  }
                }}
              >
                {promptSuggestions.map((item, index) => (
                  <option key={item.name + index} value={index}>
                    {item.name}
                  </option>
                ))}
              </select>

              <Input value={suggestionName} onChange={(event) => setSuggestionName(event.target.value)} placeholder="Suggestion name" />
              <Textarea className="min-h-24" value={suggestionText} onChange={(event) => setSuggestionText(event.target.value)} placeholder="Suggestion text" />

              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={newSuggestion}>
                  <Plus size={12} /> New
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={saveSuggestion}>
                  <Check size={12} /> Save item
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={deleteSuggestion} disabled={promptSuggestions.length <= 1}>
                  <Trash2 size={12} /> Delete
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">OpenRouter Model</label>
              <Input value={model} onChange={(event) => setModel(event.target.value)} />
            </div>

            <div className="space-y-2">
              <label className="block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Improve instruction</label>
              <Textarea
                className="min-h-24"
                value={improveInstruction}
                onChange={(event) => setImproveInstruction(event.target.value)}
                placeholder={defaultImproveInstruction}
              />
            </div>

            <Button type="button" className="w-full" onClick={improve} disabled={improvePrompt.isPending}>
              <Sparkles size={12} /> Improve with AI
            </Button>
            <div className="rounded border border-border bg-surface-high/70 p-3 text-xs text-on-surface-muted">
              Selected file: <span className="font-mono text-on-surface">{selectedLibrary?.name ?? 'none'}</span>
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
