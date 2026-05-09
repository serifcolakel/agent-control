import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiPost } from '@/api/client';
import { qk } from '@/api/keys';
import { updateSettingsResponseSchema, type SettingsResponse } from '@/types/api';
export { useUpdateSecrets } from '@/api/secrets.mutations';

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
