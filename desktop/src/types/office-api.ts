import { z } from 'zod';

export const httpMethodSchema = z.enum(['GET', 'POST', 'PUT', 'DELETE']);

export const officeApiRequestSchema = z.object({
  path: z.string().min(1),
  method: httpMethodSchema,
  body: z.unknown().optional(),
  timeoutMs: z.number().int().positive().optional(),
});

export type HttpMethod = z.infer<typeof httpMethodSchema>;
export type OfficeApiRequest = z.infer<typeof officeApiRequestSchema>;
