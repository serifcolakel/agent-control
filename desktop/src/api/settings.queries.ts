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

export function useSecrets() {
  return useQuery({
    queryKey: qk.secrets(),
    queryFn: () => apiGet('/api/secrets', secretsResponseSchema),
  });
}

export function useRuntimeInspector() {
  return useQuery({
    queryKey: qk.runtimeInspector(),
    queryFn: () => apiGet('/api/runtime-inspector', runtimeInspectorResponseSchema),
    refetchInterval: 10_000,
  });
}
