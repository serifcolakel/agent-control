import { useQuery } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { qk } from '@/api/keys';
import { versionResponseSchema } from '@/types/system';

export function useUiVersion() {
  return useQuery({
    queryKey: qk.version(),
    queryFn: async () => {
      const version = await invoke<number>('get_version');
      return versionResponseSchema.parse({ version });
    },
    refetchInterval: 2_500,
    refetchIntervalInBackground: true,
    staleTime: 0,
  });
}
