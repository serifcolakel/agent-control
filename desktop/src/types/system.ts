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

export type MetricResponse = z.infer<typeof metricResponseSchema>;
export type GitStatusResponse = z.infer<typeof gitStatusResponseSchema>;
export type NativeService = z.infer<typeof nativeServiceSchema>;
export type NativeServiceAdapter = z.infer<typeof nativeServiceAdapterSchema>;
export type NativeServicesResponse = z.infer<typeof nativeServicesResponseSchema>;
