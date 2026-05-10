import { useEffect, useMemo, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { apiRequest } from '@/api/client';
import { qk } from '@/api/keys';
import { updateSettingsResponseSchema, improvePromptResponseSchema, updateAgentPromptResponseSchema, type PromptResponse, type SettingsResponse } from '@/types/api';
import { improvePromptInputSchema, type ImprovePromptInput } from '@/types/office-api';
import { PROMPT_SUGGESTIONS_SETTINGS_KEY, serializePromptSuggestions } from '@/features/prompt-editor/prompt-suggestions';
import type { PromptSuggestion } from '@/stores/prompt.store';

type UpdateAgentPromptInput = {
  id: string;
  prompt: string;
};

type SavePromptInput = {
  suggestions: PromptSuggestion[];
};

export function useImprovePrompt() {
  const requestSeq = useRef(0);
  const abortCurrent = useMemo(() => {
    return () => {
      requestSeq.current += 1;
    };
  }, []);

  useEffect(() => {
    return () => {
      requestSeq.current += 1;
    };
  }, []);

  const mutation = useMutation({
    mutationFn: async (payload: ImprovePromptInput) => {
      const requestId = ++requestSeq.current;
      const value = await invoke<unknown>('improve_prompt', improvePromptInputSchema.parse(payload));

      if (requestId !== requestSeq.current) {
        const error = new Error('Aborted');
        error.name = 'AbortError';
        throw error;
      }

      return improvePromptResponseSchema.parse(value);
    },
  });

  return {
    ...mutation,
    abortCurrent,
  };
}

export function useSavePrompt() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({ suggestions }: SavePromptInput) =>
      apiRequest('/api/settings', updateSettingsResponseSchema, {
        method: 'POST',
        body: {
          items: {
            [PROMPT_SUGGESTIONS_SETTINGS_KEY]: serializePromptSuggestions(suggestions),
          },
        },
      }),
    onMutate: async ({ suggestions }) => {
      await qc.cancelQueries({ queryKey: qk.settings() });
      const previous = qc.getQueryData<SettingsResponse>(qk.settings());
      if (previous) {
        qc.setQueryData<SettingsResponse>(qk.settings(), {
          ...previous,
          items: {
            ...previous.items,
            [PROMPT_SUGGESTIONS_SETTINGS_KEY]: serializePromptSuggestions(suggestions),
          },
        });
      }
      return { previous };
    },
    onError: (_err, _payload, ctx) => {
      if (ctx?.previous) {
        qc.setQueryData(qk.settings(), ctx.previous);
      }
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.settings() });
    },
  });
}

export function useUpdateAgentPrompt() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, prompt }: UpdateAgentPromptInput) =>
      apiRequest(`/api/agents/${id}/prompt`, updateAgentPromptResponseSchema, {
        method: 'POST',
        body: { prompt },
      }),
    onMutate: async ({ id, prompt }) => {
      await qc.cancelQueries({ queryKey: qk.agentPrompt(id) });
      const previous = qc.getQueryData<PromptResponse>(qk.agentPrompt(id));
      if (previous) {
        qc.setQueryData<PromptResponse>(qk.agentPrompt(id), { ...previous, prompt });
      }
      return { previous };
    },
    onError: (_err, { id }, ctx) => {
      if (ctx?.previous) {
        qc.setQueryData(qk.agentPrompt(id), ctx.previous);
      }
    },
    onSuccess: async (_result, variables) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.agentPrompt(variables.id) }),
        qc.invalidateQueries({ queryKey: qk.agent(variables.id) }),
        qc.invalidateQueries({ queryKey: qk.agents() }),
      ]);
    },
  });
}
