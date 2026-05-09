import { useMutation } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { actionResponseSchema } from '@/types/api';

export type TestNotificationInput = {
  message?: string;
  telegram_bot_token?: string;
  telegram_chat_id?: string;
};

export function testNotificationMutationOptions() {
  return {
    mutationFn: async (body: TestNotificationInput = {}) => {
      const value = await invoke<unknown>('test_notification', body);
      return actionResponseSchema.parse(value);
    },
  };
}

export function useTestNotification() {
  return useMutation(testNotificationMutationOptions());
}
