import { z } from 'zod';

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

export type ImprovePromptInput = z.infer<typeof improvePromptInputSchema>;
export type TestNotificationInput = z.infer<typeof testNotificationInputSchema>;
export type ImportLegacyInput = z.infer<typeof importLegacyInputSchema>;
