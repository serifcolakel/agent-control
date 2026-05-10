import { z } from 'zod';

export const httpMethodSchema = z.enum(['GET', 'POST', 'PUT', 'DELETE']);

export const officeApiRequestSchema = z.object({
  path: z.string().min(1),
  method: httpMethodSchema,
  body: z.unknown().optional(),
  timeoutMs: z.number().int().positive().optional(),
});

export const improvePromptInputSchema = z.object({
  prompt: z.string().min(1),
  model: z.string().optional(),
  improve_instruction: z.string().optional(),
  openrouter_api_key: z.string().optional(),
  site_url: z.string().optional(),
  site_name: z.string().optional(),
});

export const testNotificationInputSchema = z.object({
  message: z.string().optional(),
  telegram_bot_token: z.string().optional(),
  telegram_chat_id: z.string().optional(),
});

export const importLegacyInputSchema = z.object({
  include: z.array(z.string()).optional(),
});

export type HttpMethod = z.infer<typeof httpMethodSchema>;
export type OfficeApiRequest = z.infer<typeof officeApiRequestSchema>;
export type ImprovePromptInput = z.infer<typeof improvePromptInputSchema>;
export type TestNotificationInput = z.infer<typeof testNotificationInputSchema>;
export type ImportLegacyInput = z.infer<typeof importLegacyInputSchema>;
