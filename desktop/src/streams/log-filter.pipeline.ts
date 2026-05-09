import type { StateItem } from '@/types/api';

export type LogCategory = 'all' | 'pre' | 'post' | 'agent';

export type LogRow = {
  id: string;
  agentId: string;
  category: Exclude<LogCategory, 'all'>;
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

export function classifyLogRow(message: string): Pick<LogRow, 'category' | 'tagClass' | 'tagText'> {
  const lower = message.toLowerCase();
  if (
    lower.includes('[task_start]') ||
    lower.includes('processing ') ||
    lower.includes('command started for')
  ) {
    return { category: 'pre', tagClass: 'pre', tagText: '[TASK START]' };
  }

  if (
    lower.includes('[task_done]') ||
    lower.includes(' status=success') ||
    lower.includes('completed with status=success')
  ) {
    return { category: 'post', tagClass: 'post', tagText: '[TASK DONE]' };
  }

  if (lower.includes('[task_blocked]') || lower.includes(' status=blocked') || lower.includes(' blocked:')) {
    return { category: 'post', tagClass: 'post', tagText: '[TASK BLOCKED]' };
  }

  if (lower.includes('[task_failed]') || lower.includes(' status=failed') || lower.includes('error')) {
    return { category: 'post', tagClass: 'post', tagText: '[TASK ERROR]' };
  }

  return { category: 'agent', tagClass: 'agent', tagText: '[AGENT LOG]' };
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
        tagClass: classified.tagClass,
        tagText: classified.tagText,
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

    return `${row.message} ${row.agentId} ${row.tagText}`.toLowerCase().includes(query);
  });
}
