import { describe, expect, it } from 'vitest';
import {
  deriveAgentStateTransitions,
  reduceAgentStatesSnapshot,
  type AgentStatesSnapshot,
  type AgentStreamMessage,
} from '@/streams/agent-sse';
import { formatUtcClock } from '@/features/dashboard/ClockWidget';
import type { StateItem } from '@/types/api';

const items: StateItem[] = [
  {
    id: 'alpha',
    role: 'lead',
    emoji: '🧠',
    color: 'cyan',
    status: 'Working',
    room: 'control',
    task: 'inspect',
    task_id: 'task-1',
    history: ['started'],
    logs: ['first log'],
    active: true,
  },
];

const initialSnapshot: AgentStatesSnapshot = {
  connection: 'connecting',
  items: [],
  errorText: null,
};

describe('agent SSE reducer', () => {
  it('promotes snapshots to connected state and clears errors', () => {
    const next = reduceAgentStatesSnapshot(initialSnapshot, {
      kind: 'snapshot',
      items,
    } satisfies AgentStreamMessage);

    expect(next).toEqual({
      connection: 'connected',
      items,
      errorText: null,
    });
  });

  it('retains the last snapshot while tracking transport status', () => {
    const snapshot = reduceAgentStatesSnapshot(
      {
        connection: 'connected',
        items,
        errorText: null,
      },
      {
        kind: 'status',
        connection: 'disconnected',
        error: 'stream closed',
      } satisfies AgentStreamMessage,
    );

    expect(snapshot).toEqual({
      connection: 'disconnected',
      items,
      errorText: 'stream closed',
    });
  });

  it('detects task lifecycle transitions for the live SSE stream', () => {
    expect(
      deriveAgentStateTransitions(
        [
          {
            ...items[0],
            active: false,
            task_id: 'task-1',
          },
        ],
        [
          {
            ...items[0],
            active: true,
            task_id: 'task-1',
          },
        ],
      ),
    ).toEqual(['taskStart']);

    expect(
      deriveAgentStateTransitions(
        [
          {
            ...items[0],
            active: true,
            task_id: 'task-1',
          },
        ],
        [
          {
            ...items[0],
            active: false,
            task_id: 'task-1',
          },
        ],
      ),
    ).toEqual(['taskDone']);

    expect(
      deriveAgentStateTransitions(
        [
          {
            ...items[0],
            active: true,
            task_id: 'task-1',
          },
        ],
        [
          {
            ...items[0],
            active: true,
            task_id: 'task-2',
          },
        ],
      ),
    ).toEqual(['statusChange']);
  });

  it('formats UTC clock snapshots for the clock widget and footer', () => {
    expect(formatUtcClock(new Date(Date.UTC(2026, 3, 12, 7, 5, 9)))).toEqual({
      time: '07:05:09',
      date: 'SUN · APR 12 · 2026',
    });
  });
});
