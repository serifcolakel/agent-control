import { useMutation, useQueryClient } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { qk } from '@/api/keys';
import { updateSecretsResponseSchema, type SecretsResponse } from '@/types/api';

type SecretsMap = Record<string, string>;

function maskSecretValue(value: string) {
  return value ? '********' : value;
}

export function useUpdateSecrets() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (items: SecretsMap) =>
      updateSecretsResponseSchema.parse(await invoke('set_secrets', { items })),
    onMutate: async (items) => {
      await qc.cancelQueries({ queryKey: qk.secrets(false) });
      await qc.cancelQueries({ queryKey: qk.secrets(true) });

      const previousMasked = qc.getQueryData<SecretsResponse>(qk.secrets(false));
      const previousRevealed = qc.getQueryData<SecretsResponse>(qk.secrets(true));

      if (previousMasked) {
        qc.setQueryData<SecretsResponse>(qk.secrets(false), {
          ...previousMasked,
          items: {
            ...previousMasked.items,
            ...Object.fromEntries(Object.entries(items).map(([key, value]) => [key, maskSecretValue(value)])),
          },
        });
      }

      if (previousRevealed) {
        qc.setQueryData<SecretsResponse>(qk.secrets(true), {
          ...previousRevealed,
          items: { ...previousRevealed.items, ...items },
        });
      }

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
