import { useQuery } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { apiGet } from '@/api/client';
import { qk } from '@/api/keys';
import {
  runtimeInspectorResponseSchema,
  settingsResponseSchema,
  type RuntimeInspectorResponse,
} from '@/types/api';
export { useSecrets, useSecretsRevealed } from '@/api/secrets.queries';

export function settingsQueryOptions() {
  return {
    queryKey: qk.settings(),
    queryFn: async () => settingsResponseSchema.parse(await invoke('get_settings')),
  };
}

export function useSettings() {
  return useQuery(settingsQueryOptions());
}

type RuntimeInspectorQueryOptions = {
  queryKey: ReturnType<typeof qk.runtimeInspector>;
  queryFn: () => Promise<RuntimeInspectorResponse>;
  enabled: boolean;
  refetchInterval: number | false;
};

export function runtimeInspectorQueryOptions(enabled = true): RuntimeInspectorQueryOptions {
  return {
    queryKey: qk.runtimeInspector(),
    queryFn: () => apiGet('/api/runtime-inspector', runtimeInspectorResponseSchema),
    enabled,
    refetchInterval: enabled ? 2_000 : false,
  };
}

export function useRuntimeInspector(enabled = true) {
  return useQuery<RuntimeInspectorResponse, Error, RuntimeInspectorResponse, ReturnType<typeof qk.runtimeInspector>>(
    runtimeInspectorQueryOptions(enabled),
  );
}
