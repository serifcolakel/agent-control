import { z } from 'zod';

export const metricResponseSchema = z.object({
  percent: z.number(),
  label: z.string(),
  detail: z.string(),
  available: z.boolean(),
});

export const gitStatusResponseSchema = z.object({
  branch: z.string(),
  changed_files: z.array(z.string()),
});

export const nativeServiceSchema = z.object({
  name: z.string(),
  pid: z.number().nullable().optional(),
  status: z.string(),
});

export const nativeServiceAdapterSchema = z.enum(['launchd', 'windows-service', 'systemd-user']);

export const nativeServicesResponseSchema = z.object({
  adapter: nativeServiceAdapterSchema,
  items: z.array(nativeServiceSchema),
});

export const systemProcessSchema = z.object({
  name: z.string(),
  kind: z.string(),
  command: z.string(),
  pid: z.number().nullable(),
  cpu_pct: z.number(),
  mem_pct: z.number(),
  active: z.boolean(),
});

export const systemInfoResponseSchema = z.object({
  cpu_pct: z.number(),
  ram_pct: z.number(),
  opencode_active: z.boolean(),
  native_service_adapter: nativeServiceAdapterSchema,
  processes: z.array(systemProcessSchema),
  native_services: z.array(nativeServiceSchema),
});

export const versionResponseSchema = z.object({
  version: z.number(),
});

export type MetricResponse = z.infer<typeof metricResponseSchema>;
export type GitStatusResponse = z.infer<typeof gitStatusResponseSchema>;
export type NativeService = z.infer<typeof nativeServiceSchema>;
export type NativeServiceAdapter = z.infer<typeof nativeServiceAdapterSchema>;
export type NativeServicesResponse = z.infer<typeof nativeServicesResponseSchema>;
export type SystemProcess = z.infer<typeof systemProcessSchema>;
export type SystemInfoResponse = z.infer<typeof systemInfoResponseSchema>;
export type VersionResponse = z.infer<typeof versionResponseSchema>;
