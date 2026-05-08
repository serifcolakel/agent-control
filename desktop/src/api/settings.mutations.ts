import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiPost } from '@/api/client';
import { qk } from '@/api/keys';
import { updateSecretsResponseSchema, updateSettingsResponseSchema } from '@/types/api';

type SettingsMap = Record<string, string>;

export function useUpdateSettings() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (items: SettingsMap) => apiPost('/api/settings', updateSettingsResponseSchema, { items }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.settings() });
    },
  });
}

export function useUpdateSecrets() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (items: SettingsMap) => apiPost('/api/secrets', updateSecretsResponseSchema, { items }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.secrets() });
    },
  });
}
