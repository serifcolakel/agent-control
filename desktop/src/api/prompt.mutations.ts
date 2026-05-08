import { useEffect, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { apiRequest } from '@/api/client';
import { improvePromptResponseSchema } from '@/types/api';

type ImprovePromptInput = {
  prompt: string;
  model?: string;
  improve_instruction?: string;
};

export function useImprovePrompt() {
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  return useMutation({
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
}
