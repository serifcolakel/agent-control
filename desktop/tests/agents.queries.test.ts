import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentPromptQueryOptions, agentQueryOptions, agentTasksQueryOptions, agentsQueryOptions } from '@/api/agents.queries';
import type { AgentsResponse, PromptResponse, TasksResponse } from '@/types/api';

const invoke = vi.hoisted(() => vi.fn());

vi.mock('@tauri-apps/api/core', () => ({
  invoke,
}));

beforeEach(() => {
  invoke.mockReset();
});

describe('agents query options', () => {
  it('loads the agent list through the sidecar base URL', async () => {
    const response: AgentsResponse = {
      items: [
        {
          id: 'alpha',
          role: 'lead',
          provider: 'cli',
        },
      ],
    };

    invoke.mockResolvedValueOnce(response);
    await expect(agentsQueryOptions().queryFn()).resolves.toEqual(response);
  });

  it('resolves a single agent from the shared list query', async () => {
    const response: AgentsResponse = {
      items: [
        {
          id: 'alpha',
          role: 'lead',
          provider: 'cli',
        },
        {
          id: 'beta',
          role: 'reviewer',
          provider: 'noop',
        },
      ],
    };

    invoke.mockResolvedValueOnce(response);
    await expect(agentQueryOptions('beta').queryFn()).resolves.toEqual(response.items[1]);
    expect(agentQueryOptions('beta').enabled).toBe(true);
    expect(agentQueryOptions('').enabled).toBe(false);
  });

  it('fetches prompt and task endpoints with the expected path shape', async () => {
    const promptResponse: PromptResponse = {
      id: 'alpha',
      prompt: 'prompt body',
    };
    const tasksResponse: TasksResponse = {
      items: [],
    };

    invoke.mockResolvedValueOnce(promptResponse);
    invoke.mockResolvedValueOnce(tasksResponse);
    await expect(agentPromptQueryOptions('alpha').queryFn()).resolves.toEqual(promptResponse);
    await expect(agentTasksQueryOptions('alpha', 'local').queryFn()).resolves.toEqual(tasksResponse);
    expect(agentPromptQueryOptions('alpha').enabled).toBe(true);
    expect(agentPromptQueryOptions('').enabled).toBe(false);
    expect(agentTasksQueryOptions('alpha', 'local').queryKey).toEqual(['agents', 'alpha', 'tasks', 'local']);
  });
});
