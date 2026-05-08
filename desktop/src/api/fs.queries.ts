import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/api/client';
import { qk } from '@/api/keys';
import { fsDirsResponseSchema } from '@/types/api';

export function useFsDirs(path?: string | null) {
  const suffix = path ? `?path=${encodeURIComponent(path)}` : '';

  return useQuery({
    queryKey: qk.fsDirs(path),
    queryFn: () => apiGet(`/api/fs/dirs${suffix}`, fsDirsResponseSchema),
  });
}
