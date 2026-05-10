import { useMutation } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { importLegacyResponseSchema } from '@/types/api';
import { importLegacyInputSchema, type ImportLegacyInput } from '@/types/office-api';

export function useImportLegacy() {
  return useMutation({
    mutationFn: async (body: ImportLegacyInput = {}) => {
      const value = await invoke<unknown>('import_legacy', importLegacyInputSchema.parse(body));
      return importLegacyResponseSchema.parse(value);
    },
  });
}
