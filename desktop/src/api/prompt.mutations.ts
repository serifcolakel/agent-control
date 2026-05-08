import { useEffect, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/api/client';
import { qk } from '@/api/keys';
import { improvePromptResponseSchema, updateAgentPromptResponseSchema, type PromptResponse } from '@/types/api';

type ImprovePromptInput = {
  prompt: string;
  model?: string;
  improve_instruction?: string;
};

type UpdateAgentPromptInput = {
  id: string;
  prompt: string;
};

export function useImprovePrompt() {
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const mutation = useMutation({
    mutationFn: async (payload: ImprovePromptInput) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      return apiRequest('/api/prompt/improve', improvePromptResponseSchema, {
        method: 'POST',
        body: payload,
        signal: controller.signal,
        timeoutMs: 45_000,
      });
    },
  });

  return {
    ...mutation,
    abortCurrent: () => abortRef.current?.abort(),
  };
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
