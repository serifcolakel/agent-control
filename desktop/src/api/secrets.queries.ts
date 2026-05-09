import { useQuery } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { qk } from '@/api/keys';
import { secretsResponseSchema } from '@/types/api';

export function secretsQueryOptions(reveal = false) {
  return {
    queryKey: qk.secrets(reveal),
    queryFn: async () => secretsResponseSchema.parse(await invoke('get_secrets', { reveal })),
  };
}

export function useSecrets(reveal = false) {
  return useQuery(secretsQueryOptions(reveal));
}

export function useSecretsRevealed() {
  return useSecrets(true);
}
