import { beforeEach, describe, expect, it } from 'vitest';
import { defaultImproveInstruction, defaultPromptSuggestions, usePromptStore } from '@/stores/prompt.store';

beforeEach(() => {
  localStorage.clear();
  usePromptStore.setState(usePromptStore.getInitialState(), true);
});

describe('prompt store', () => {
  it('ships the prompt editor with the seeded instructions and suggestions', () => {
    const state = usePromptStore.getState();

    expect(state.selectedPromptLibraryIdx).toBe(0);
    expect(state.selectedPromptSuggestionIdx).toBe(0);
    expect(state.promptDraft).toBe('');
    expect(state.improveInstruction).toBe(defaultImproveInstruction);
    expect(state.promptSuggestions).toEqual(defaultPromptSuggestions);
  });

  it('updates draft, selection, and suggestion list state', () => {
    const store = usePromptStore.getState();

    store.internal_setSelectedPromptLibraryIdx(2);
    store.internal_setSelectedPromptSuggestionIdx(3);
    store.internal_setPromptDraft('draft');
    store.internal_setImproveInstruction('improve this');
    store.internal_setPromptSuggestions([{ name: 'Custom', text: 'custom prompt' }]);

    expect(usePromptStore.getState()).toMatchObject({
      selectedPromptLibraryIdx: 2,
      selectedPromptSuggestionIdx: 3,
      promptDraft: 'draft',
      improveInstruction: 'improve this',
      promptSuggestions: [{ name: 'Custom', text: 'custom prompt' }],
    });
  });
});
