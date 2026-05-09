import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/api/client';
import { qk } from '@/api/keys';
import { secretsResponseSchema } from '@/types/api';

export function secretsQueryOptions(reveal = false) {
  return {
    queryKey: qk.secrets(reveal),
    queryFn: () => apiGet(`/api/secrets?reveal=${reveal ? 'true' : 'false'}`, secretsResponseSchema),
  };
}

export function useSecrets(reveal = false) {
  return useQuery(secretsQueryOptions(reveal));
}

export function useSecretsRevealed() {
  return useSecrets(true);
}
