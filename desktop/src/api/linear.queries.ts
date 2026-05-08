import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/api/client';
import { qk } from '@/api/keys';
import { linearIssueSchema } from '@/types/api';

export function useLinearIssue(id: string) {
  return useQuery({
    queryKey: qk.linearIssue(id),
    queryFn: () => apiGet(`/api/issue/${id}`, linearIssueSchema),
    enabled: id.length > 0,
  });
}
