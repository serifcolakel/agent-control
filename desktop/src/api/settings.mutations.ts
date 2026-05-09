import { useMutation, useQueryClient } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { qk } from '@/api/keys';
import { updateSettingsResponseSchema, type SettingsResponse } from '@/types/api';
export { useUpdateSecrets } from '@/api/secrets.mutations';

type SettingsMap = Record<string, string>;

export function useUpdateSettings() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (items: SettingsMap) =>
      updateSettingsResponseSchema.parse(await invoke('set_settings', { items })),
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
