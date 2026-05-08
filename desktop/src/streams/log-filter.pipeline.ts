import { combineLatest, type Observable } from 'rxjs';
import { debounceTime, map } from 'rxjs/operators';

export type LogCategory = 'all' | 'pre' | 'post' | 'agent';

export type LogRow = {
  id: string;
  agentId: string;
  category: Exclude<LogCategory, 'all'>;
  label: string;
  message: string;
  timestamp: string;
};

export function normalizeLogLine(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const lower = value.toLowerCase();
  if (lower === '[cycle_start] -' || lower === '[idle] -') return null;
  return value;
}

export function classifyLogRow(message: string): Pick<LogRow, 'category' | 'label'> {
  const lower = message.toLowerCase();
  if (
    lower.includes('[task_start]') ||
    lower.includes('processing ') ||
    lower.includes('command started for')
  ) {
    return { category: 'pre', label: '[TASK START]' };
  }

  if (
    lower.includes('[task_done]') ||
    lower.includes(' status=success') ||
    lower.includes('completed with status=success')
  ) {
    return { category: 'post', label: '[TASK DONE]' };
  }

  if (lower.includes('[task_blocked]') || lower.includes(' status=blocked') || lower.includes(' blocked:')) {
    return { category: 'post', label: '[TASK BLOCKED]' };
  }

  if (lower.includes('[task_failed]') || lower.includes(' status=failed') || lower.includes('error')) {
    return { category: 'post', label: '[TASK ERROR]' };
  }

  return { category: 'agent', label: '[AGENT LOG]' };
}

export function createFilteredLogRows(
  rows$: Observable<LogRow[]>,
  filter$: Observable<LogCategory>,
  search$: Observable<string>,
): Observable<LogRow[]> {
  return combineLatest([rows$, filter$, search$.pipe(debounceTime(150))]).pipe(
    map(([rows, filter, search]) => {
      const query = search.trim().toLowerCase();
      return rows.filter((row) => {
        if (filter !== 'all' && row.category !== filter) {
          return false;
        }
        if (!query) {
          return true;
        }
        return `${row.message} ${row.agentId} ${row.label}`.toLowerCase().includes(query);
      });
    }),
  );
}
