import { useQuery } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { qk } from '@/api/keys';
import {
  gitStatusResponseSchema,
  metricResponseSchema,
  nativeServicesResponseSchema,
  systemInfoResponseSchema,
  type MetricResponse,
  type SystemInfoResponse,
} from '@/types/system';

async function invokeMetric(command: 'sys_cpu' | 'sys_mem' | 'sys_battery'): Promise<MetricResponse> {
  const value = await invoke<unknown>(command);
  return metricResponseSchema.parse(value);
}

export function systemCpuQueryOptions() {
  return {
    queryKey: qk.systemCpu(),
    queryFn: () => invokeMetric('sys_cpu'),
    refetchInterval: 2_000,
  };
}

export function useSystemCpu() {
  return useQuery(systemCpuQueryOptions());
}

export function systemMemQueryOptions() {
  return {
    queryKey: qk.systemMem(),
    queryFn: () => invokeMetric('sys_mem'),
    refetchInterval: 2_000,
  };
}

export function useSystemMem() {
  return useQuery(systemMemQueryOptions());
}

export function systemBatteryQueryOptions() {
  return {
    queryKey: qk.systemBattery(),
    queryFn: () => invokeMetric('sys_battery'),
    refetchInterval: 2_000,
  };
}

export function useSystemBattery() {
  return useQuery(systemBatteryQueryOptions());
}

export function gitStatusQueryOptions() {
  return {
    queryKey: qk.gitStatus(),
    queryFn: async () => {
      const value = await invoke<unknown>('git_status');
      return gitStatusResponseSchema.parse(value);
    },
    refetchInterval: 5_000,
  };
}

export function useGitStatus() {
  return useQuery(gitStatusQueryOptions());
}

export function nativeServicesQueryOptions() {
  return {
    queryKey: qk.nativeServices(),
    queryFn: async () => {
      const value = await invoke<unknown>('native_services');
      return nativeServicesResponseSchema.parse(value);
    },
    refetchInterval: 5_000,
  };
}

export function useNativeServices() {
  return useQuery(nativeServicesQueryOptions());
}

export function systemInfoQueryOptions() {
  return {
    queryKey: qk.systemInfo(),
    queryFn: async () => {
      const value = await invoke<unknown>('get_system_info');
      return systemInfoResponseSchema.parse(value);
    },
    refetchInterval: 5_000,
  };
}

export function useSystemInfo() {
  return useQuery<SystemInfoResponse>(systemInfoQueryOptions());
}

export { useUiVersion } from '@/hooks/useUiVersion';
