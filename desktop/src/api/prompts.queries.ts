import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/api/client';
import { qk } from '@/api/keys';
import { promptLibraryResponseSchema } from '@/types/api';

export function usePromptLibraries() {
  return useQuery({
    queryKey: qk.promptLibraries(),
    queryFn: () => apiGet('/api/prompts', promptLibraryResponseSchema),
  });
}
