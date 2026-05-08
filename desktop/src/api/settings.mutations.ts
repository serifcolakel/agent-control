import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiPost } from '@/api/client';
import { qk } from '@/api/keys';
import { updateSecretsResponseSchema, updateSettingsResponseSchema, type SecretsResponse, type SettingsResponse } from '@/types/api';

type SettingsMap = Record<string, string>;

export function useUpdateSettings() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (items: SettingsMap) => apiPost('/api/settings', updateSettingsResponseSchema, { items }),
    onMutate: async (items) => {
      await qc.cancelQueries({ queryKey: qk.settings() });
      const previous = qc.getQueryData<SettingsResponse>(qk.settings());
      if (previous) {
        qc.setQueryData<SettingsResponse>(qk.settings(), {
          ...previous,
          items: { ...previous.items, ...items },
        });
      }
      return { previous };
    },
    onError: (_err, _items, ctx) => {
      if (ctx?.previous) {
        qc.setQueryData(qk.settings(), ctx.previous);
      }
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.settings() });
    },
  });
}

export function useUpdateSecrets() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (items: SettingsMap) => apiPost('/api/secrets', updateSecretsResponseSchema, { items }),
    onMutate: async (items) => {
      await qc.cancelQueries({ queryKey: qk.secrets(true) });
      const previousMasked = qc.getQueryData<SecretsResponse>(qk.secrets(false));
      const previousRevealed = qc.getQueryData<SecretsResponse>(qk.secrets(true));
      const nextMasked = previousMasked
        ? { ...previousMasked, items: { ...previousMasked.items, ...Object.fromEntries(Object.keys(items).map((key) => [key, '********'])) } }
        : undefined;
      const nextRevealed = previousRevealed
        ? { ...previousRevealed, items: { ...previousRevealed.items, ...items } }
        : undefined;
      if (nextMasked) qc.setQueryData<SecretsResponse>(qk.secrets(false), nextMasked);
      if (nextRevealed) qc.setQueryData<SecretsResponse>(qk.secrets(true), nextRevealed);
      return { previousMasked, previousRevealed };
    },
    onError: (_err, _items, ctx) => {
      if (ctx?.previousMasked) {
        qc.setQueryData(qk.secrets(false), ctx.previousMasked);
      }
      if (ctx?.previousRevealed) {
        qc.setQueryData(qk.secrets(true), ctx.previousRevealed);
      }
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.secrets(false) });
      await qc.invalidateQueries({ queryKey: qk.secrets(true) });
    },
  });
}
