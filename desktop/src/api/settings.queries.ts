import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/api/client';
import { qk } from '@/api/keys';
import { runtimeInspectorResponseSchema, secretsResponseSchema, settingsResponseSchema } from '@/types/api';

export function useSettings() {
  return useQuery({
    queryKey: qk.settings(),
    queryFn: () => apiGet('/api/settings', settingsResponseSchema),
  });
}

export function useSecrets(reveal = false) {
  return useQuery({
    queryKey: qk.secrets(reveal),
    queryFn: () => apiGet(`/api/secrets?reveal=${reveal ? 'true' : 'false'}`, secretsResponseSchema),
  });
}

export function useRuntimeInspector() {
  return useQuery({
    queryKey: qk.runtimeInspector(),
    queryFn: () => apiGet('/api/runtime-inspector', runtimeInspectorResponseSchema),
    refetchInterval: 2_000,
  });
}
