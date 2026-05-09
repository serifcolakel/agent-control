import { useQuery } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { qk } from '@/api/keys';
import { promptLibraryResponseSchema } from '@/types/api';

export function promptLibraryQueryOptions() {
  return {
    queryKey: qk.promptLibraries(),
    queryFn: async () => promptLibraryResponseSchema.parse(await invoke('prompt_library')),
    staleTime: 60_000,
  };
}

export function usePromptLibrary() {
  return useQuery(promptLibraryQueryOptions());
}

export function usePromptLibraries() {
  return usePromptLibrary();
}
