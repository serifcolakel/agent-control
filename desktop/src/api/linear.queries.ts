import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/api/client';
import { qk } from '@/api/keys';
import { linearIssueSchema } from '@/types/api';

async function fetchLinearIssue(id: string, signal?: AbortSignal) {
  const issue = await apiGet(`/api/issue/${encodeURIComponent(id)}`, linearIssueSchema, signal);

  if (issue.error) {
    throw new Error(issue.error);
  }

  return issue;
}

export function useLinearIssue(id: string, enabled = true) {
  const normalizedId = id.trim();

  return useQuery({
    queryKey: qk.linearIssue(normalizedId),
    queryFn: ({ signal }) => fetchLinearIssue(normalizedId, signal),
    enabled: enabled && normalizedId.length > 0,
    retry: false,
    staleTime: 30_000,
  });
}
