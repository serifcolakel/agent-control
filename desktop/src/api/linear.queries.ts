import { useQuery } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { qk } from '@/api/keys';
import { linearIssueSchema } from '@/types/api';

async function fetchLinearIssue(id: string) {
  const issue = linearIssueSchema.parse(await invoke('linear_issue', { id }));

  if (issue.error) {
    throw new Error(issue.error);
  }

  return issue;
}

export function useLinearIssue(id: string, enabled = true) {
  const normalizedId = id.trim();

  return useQuery({
    queryKey: qk.linearIssue(normalizedId),
    queryFn: () => fetchLinearIssue(normalizedId),
    enabled: enabled && normalizedId.length > 0,
    retry: false,
    staleTime: 30_000,
  });
}
