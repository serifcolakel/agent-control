import { useQuery } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { qk } from '@/api/keys';
import { fsDirsResponseSchema } from '@/types/api';

export function fsDirsQueryOptions(path?: string | null) {
  return {
    queryKey: qk.fsDirs(path),
    queryFn: async () => fsDirsResponseSchema.parse(await invoke('list_directories', { path })),
  };
}

export function useFsDirs(path?: string | null) {
  return useQuery({
    ...fsDirsQueryOptions(path),
  });
}
