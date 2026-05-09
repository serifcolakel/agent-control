import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/api/client';
import { qk } from '@/api/keys';
import { runtimeInspectorResponseSchema, settingsResponseSchema } from '@/types/api';
export { useSecrets, useSecretsRevealed } from '@/api/secrets.queries';

export function useSettings() {
  return useQuery({
    queryKey: qk.settings(),
    queryFn: () => apiGet('/api/settings', settingsResponseSchema),
  });
}

export function useRuntimeInspector(enabled = true) {
  return useQuery({
    queryKey: qk.runtimeInspector(),
    queryFn: () => apiGet('/api/runtime-inspector', runtimeInspectorResponseSchema),
    enabled,
    refetchInterval: enabled ? 2_000 : false,
  });
}
