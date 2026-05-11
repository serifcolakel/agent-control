import type { StateItem } from '@/types/api';
import { combineLatest, debounceTime, map, type Observable } from 'rxjs';

export type LogCategory = 'all' | 'pre' | 'post' | 'agent';

export type LogRow = {
  id: string;
  agentId: string;
  category: Exclude<LogCategory, 'all'>;
  label: string;
  tagClass: Exclude<LogCategory, 'all'>;
  tagText: string;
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
    lower.includes(' status=completed') ||
    lower.includes(' status=success') ||
    lower.includes('completed with status=completed') ||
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

export function shortAgentId(agentId: string) {
  return agentId.length > 18 ? `${agentId.slice(0, 18)}...` : agentId;
}

export function buildLogRows(liveStates: StateItem[]): LogRow[] {
  const seen = new Set<string>();
  const now = new Date().toTimeString().slice(0, 8);
  const rows: LogRow[] = [];

  for (const item of liveStates) {
    for (const raw of item.logs.slice(-25)) {
      const normalized = normalizeLogLine(raw);
      if (!normalized) continue;

      const key = `${item.id}::${normalized}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const classified = classifyLogRow(normalized);
      rows.push({
        id: key,
        agentId: item.id,
        category: classified.category,
        label: classified.label,
        tagClass: classified.category,
        tagText: classified.label,
        message: normalized,
        timestamp: now,
      });
    }
  }

  return rows.slice(-120);
}

export function filterLogRows(rows: LogRow[], filter: LogCategory, search: string): LogRow[] {
  const query = search.trim().toLowerCase();

  return rows.filter((row) => {
    if (filter !== 'all' && row.category !== filter) {
      return false;
    }

    if (!query) {
      return true;
    }

    return `${row.message} ${row.agentId} ${row.tagText || row.label}`.toLowerCase().includes(query);
  });
}

export function createFilteredLogRows(
  rows$: Observable<LogRow[]>,
  filter$: Observable<LogCategory>,
  search$: Observable<string>,
): Observable<LogRow[]> {
  return combineLatest([rows$, filter$, search$.pipe(debounceTime(1))]).pipe(
    map(([rows, filter, search]) => filterLogRows(rows, filter, search)),
  );
}
