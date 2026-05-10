import { useMutation } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { actionResponseSchema } from '@/types/api';
import { testNotificationInputSchema, type TestNotificationInput } from '@/types/office-api';

export function testNotificationMutationOptions() {
  return {
    mutationFn: async (body: TestNotificationInput = {}) => {
      const value = await invoke<unknown>('test_notification', testNotificationInputSchema.parse(body));
      return actionResponseSchema.parse(value);
    },
  };
}

export function useTestNotification() {
  return useMutation(testNotificationMutationOptions());
}
