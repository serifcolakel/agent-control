import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type PromptSuggestion = {
  name: string;
  text: string;
};

type PromptStore = {
  selectedPromptLibraryIdx: number;
  selectedPromptSuggestionIdx: number;
  promptDraft: string;
  improveInstruction: string;
  promptSuggestions: PromptSuggestion[];
  internal_setSelectedPromptLibraryIdx: (idx: number) => void;
  internal_setSelectedPromptSuggestionIdx: (idx: number) => void;
  internal_setPromptDraft: (text: string) => void;
  internal_setImproveInstruction: (text: string) => void;
  internal_setPromptSuggestions: (items: PromptSuggestion[]) => void;
};

const DEFAULT_IMPROVE_INSTRUCTION =
  'Improve the following system/developer prompt for autonomous coding agents. Keep intent unchanged, make it clearer, more testable, and robust for non-interactive execution. Return only improved prompt text.';

export const defaultPromptSuggestions: PromptSuggestion[] = [
  { name: 'Dev - Strict Workflow', text: 'Return JSON only with keys: status, summary, blockers, next_action. Follow mandatory git workflow and include concrete commands run.' },
  { name: 'Dev - Lint Fix', text: 'Fix only lint errors for the task scope. Avoid formatter noise. Run lint command and report result with exact command and exit code.' },
  { name: 'Dev - Bugfix Minimal', text: 'Apply minimal fix with smallest safe diff. Keep existing architecture/patterns. Add focused tests only where behavior changed.' },
  { name: 'Dev - Refactor Safe', text: 'Refactor for duplication reduction without behavior change. Preserve public contracts and add regression checks.' },
  { name: 'Reviewer - Code Review', text: 'Review by severity first. Report only concrete issues with file references and risk impact. If no issue, say explicitly.' },
];

export const usePromptStore = create<PromptStore>()(
  persist(
    (set) => ({
      selectedPromptLibraryIdx: 0,
      selectedPromptSuggestionIdx: 0,
      promptDraft: '',
      improveInstruction: DEFAULT_IMPROVE_INSTRUCTION,
      promptSuggestions: defaultPromptSuggestions,
      internal_setSelectedPromptLibraryIdx: (idx) => set({ selectedPromptLibraryIdx: idx }),
      internal_setSelectedPromptSuggestionIdx: (idx) => set({ selectedPromptSuggestionIdx: idx }),
      internal_setPromptDraft: (text) => set({ promptDraft: text }),
      internal_setImproveInstruction: (text) => set({ improveInstruction: text }),
      internal_setPromptSuggestions: (items) => set({ promptSuggestions: items }),
    }),
    {
      name: 'agent-ctrl-prompt',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        selectedPromptLibraryIdx: state.selectedPromptLibraryIdx,
        selectedPromptSuggestionIdx: state.selectedPromptSuggestionIdx,
        promptDraft: state.promptDraft,
        improveInstruction: state.improveInstruction,
        promptSuggestions: state.promptSuggestions,
      }),
    },
  ),
);

export const defaultImproveInstruction = DEFAULT_IMPROVE_INSTRUCTION;
