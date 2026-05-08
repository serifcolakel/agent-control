import { beforeEach, describe, expect, it } from 'vitest';
import { selectActiveCount, selectBlockedCount, selectEventsCount, selectWorkingCount, useAgentsStore, type AgentsStore } from '@/stores/agents.store';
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
    logs: ['first log', 'second log'],
    active: true,
  },
  {
    id: 'beta',
    role: 'reviewer',
    emoji: '🛠',
    color: 'amber',
    status: 'Blocked',
    room: 'support',
    task: 'triage',
    task_id: null,
    history: [],
    logs: ['blocked log'],
    active: false,
  },
];

beforeEach(() => {
  useAgentsStore.setState({ items: [] });
});

describe('agents store', () => {
  it('tracks live items through the internal setter', () => {
    useAgentsStore.getState().internal_setItems(items);

    expect(useAgentsStore.getState().items).toEqual(items);
  });

  it('derives dashboard counts from the current snapshot', () => {
    const state = { items, internal_setItems: () => void 0 } as AgentsStore;

    expect(selectActiveCount(state)).toBe(1);
    expect(selectWorkingCount(state)).toBe(1);
    expect(selectBlockedCount(state)).toBe(1);
    expect(selectEventsCount(state)).toBe(3);
  });
});
