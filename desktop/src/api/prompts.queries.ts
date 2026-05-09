import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/api/client';
import { qk } from '@/api/keys';
import { promptLibraryResponseSchema } from '@/types/api';

export function promptLibraryQueryOptions() {
  return {
    queryKey: qk.promptLibraries(),
    queryFn: () => apiGet('/api/prompts', promptLibraryResponseSchema),
    staleTime: 60_000,
  };
}

export function usePromptLibrary() {
  return useQuery(promptLibraryQueryOptions());
}

export function usePromptLibraries() {
  return usePromptLibrary();
}
