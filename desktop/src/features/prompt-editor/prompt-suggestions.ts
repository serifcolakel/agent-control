import { defaultPromptSuggestions, type PromptSuggestion } from '@/stores/prompt.store';

export const PROMPT_SUGGESTIONS_SETTINGS_KEY = 'PROMPT_SUGGESTIONS_JSON';

export function normalizePromptSuggestions(value: unknown): PromptSuggestion[] {
  if (!Array.isArray(value)) return [...defaultPromptSuggestions];

  const items = value
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const candidate = item as Partial<PromptSuggestion>;
      const name = typeof candidate.name === 'string' ? candidate.name.trim() : '';
      const text = typeof candidate.text === 'string' ? candidate.text : '';
      if (!name && !text) return null;
      return {
        name: name || 'Suggestion',
        text,
      };
    })
    .filter((item): item is PromptSuggestion => item !== null);

  return items.length ? items : [...defaultPromptSuggestions];
}

export function parsePromptSuggestions(raw: string | undefined | null): PromptSuggestion[] {
  if (!raw) return [...defaultPromptSuggestions];

  try {
    return normalizePromptSuggestions(JSON.parse(raw));
  } catch {
    return [...defaultPromptSuggestions];
  }
}

export function serializePromptSuggestions(items: PromptSuggestion[]): string {
  return JSON.stringify(items);
}
