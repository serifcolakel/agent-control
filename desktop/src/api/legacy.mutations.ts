import { useMutation } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { importLegacyResponseSchema } from '@/types/api';

type ImportLegacyInput = {
  include?: string[];
};

export function useImportLegacy() {
  return useMutation({
    mutationFn: async (body: ImportLegacyInput = {}) => {
      const value = await invoke<unknown>('import_legacy', body);
      return importLegacyResponseSchema.parse(value);
    },
  });
}
