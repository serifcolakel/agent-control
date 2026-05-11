import { TestScheduler } from 'rxjs/testing';
import { describe, expect, it } from 'vitest';
import { classifyLogRow, createFilteredLogRows, normalizeLogLine, type LogCategory, type LogRow } from '@/streams/log-filter.pipeline';

describe('log filter pipeline', () => {
  it('normalizes and classifies task log lines', () => {
    expect(normalizeLogLine('   ')).toBeNull();
    expect(normalizeLogLine('[cycle_start] -')).toBeNull();
    expect(normalizeLogLine('  [task_start] processing  ')).toBe('[task_start] processing');

    expect(classifyLogRow('[TASK_START] processing task')).toEqual({ category: 'pre', label: '[TASK START]' });
    expect(classifyLogRow('completed with status=completed')).toEqual({ category: 'post', label: '[TASK DONE]' });
    expect(classifyLogRow('completed with status=success')).toEqual({ category: 'post', label: '[TASK DONE]' });
    expect(classifyLogRow(' status=blocked while waiting on token')).toEqual({ category: 'post', label: '[TASK BLOCKED]' });
    expect(classifyLogRow('error while polling')).toEqual({ category: 'post', label: '[TASK ERROR]' });
    expect(classifyLogRow('regular agent message')).toEqual({ category: 'agent', label: '[AGENT LOG]' });
  });

  it('filters rows by category and debounced search input', () => {
    const scheduler = new TestScheduler((actual, expected) => {
      expect(actual).toEqual(expected);
    });

    scheduler.run(({ cold, expectObservable }) => {
      const rows: LogRow[] = [
        {
          id: 'alpha-1',
          agentId: 'alpha',
          category: 'pre',
          label: '[TASK START]',
          message: '[task_start] processing alpha',
          timestamp: '12:00:00',
        },
        {
          id: 'beta-1',
          agentId: 'beta',
          category: 'agent',
          label: '[AGENT LOG]',
          message: 'beta heartbeat',
          timestamp: '12:00:00',
        },
      ];

      const rows$ = cold('a|', { a: rows });
      const filter$ = cold('a|', { a: 'pre' as LogCategory });
      const search$ = cold('a|', { a: '' });

      const result$ = createFilteredLogRows(rows$, filter$, search$);

      expectObservable(result$).toBe('1ms (a|)', {
        a: [rows[0]],
      });
    });
  });
});
