import { describe, expect, it } from 'vitest';
import {
  reduceAgentStatesSnapshot,
  type AgentStatesSnapshot,
  type AgentStreamMessage,
} from '@/streams/agent-sse';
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
});
