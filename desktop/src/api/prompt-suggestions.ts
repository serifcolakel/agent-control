import { useMemo } from 'react';
import { useSettings } from '@/api/settings.queries';
import { PROMPT_SUGGESTIONS_SETTINGS_KEY, parsePromptSuggestions, serializePromptSuggestions } from '@/features/prompt-editor/prompt-suggestions';
import type { PromptSuggestion } from '@/stores/prompt.store';

export function usePromptSuggestions() {
  const settingsQuery = useSettings();
  const promptSuggestions = useMemo(() => {
    return parsePromptSuggestions(settingsQuery.data?.items[PROMPT_SUGGESTIONS_SETTINGS_KEY]);
  }, [settingsQuery.data?.items]);

  return {
    ...settingsQuery,
    promptSuggestions,
  };
}

export function promptSuggestionsToSettingsValue(items: PromptSuggestion[]) {
  return {
    [PROMPT_SUGGESTIONS_SETTINGS_KEY]: serializePromptSuggestions(items),
  };
}
