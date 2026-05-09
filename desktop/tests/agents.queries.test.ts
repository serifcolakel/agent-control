import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { agentPromptQueryOptions, agentQueryOptions, agentTasksQueryOptions, agentsQueryOptions } from '@/api/agents.queries';
import type { AgentsResponse, PromptResponse, TasksResponse } from '@/types/api';

const invoke = vi.hoisted(() => vi.fn());

vi.mock('@tauri-apps/api/core', () => ({
  invoke,
}));

const server = setupServer();

beforeEach(() => {
  invoke.mockImplementation(async (command: string) => {
    if (command === 'get_sidecar_port') return 8080;
    throw new Error(`unexpected invoke: ${command}`);
  });
  server.listen({ onUnhandledRequest: 'error' });
});

afterEach(() => {
  server.resetHandlers();
  server.close();
  vi.clearAllMocks();
});

afterAll(() => {
  server.close();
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

    invoke.mockImplementation(async (command: string) => {
      if (command === 'list_agents') return response;
      throw new Error(`unexpected invoke: ${command}`);
    });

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

    invoke.mockImplementation(async (command: string) => {
      if (command === 'list_agents') return response;
      throw new Error(`unexpected invoke: ${command}`);
    });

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

    invoke.mockImplementation(async (command: string, args?: { id?: string }) => {
      if (command === 'get_agent_prompt') {
        expect(args).toEqual({ id: 'alpha' });
        return promptResponse;
      }
      if (command === 'get_sidecar_port') {
        return 8080;
      }
      throw new Error(`unexpected invoke: ${command}`);
    });

    server.use(
      http.get('http://127.0.0.1:8080/api/agents/alpha/prompt', () => HttpResponse.json(promptResponse)),
      http.get('http://127.0.0.1:8080/api/agents/alpha/tasks', ({ request }) => {
        expect(new URL(request.url).searchParams.get('source')).toBe('local');
        return HttpResponse.json(tasksResponse);
      }),
    );

    await expect(agentPromptQueryOptions('alpha').queryFn()).resolves.toEqual(promptResponse);
    await expect(agentTasksQueryOptions('alpha', 'local').queryFn()).resolves.toEqual(tasksResponse);
    expect(agentPromptQueryOptions('alpha').enabled).toBe(true);
    expect(agentPromptQueryOptions('').enabled).toBe(false);
    expect(agentTasksQueryOptions('alpha', 'local').queryKey).toEqual(['agents', 'alpha', 'tasks', 'local']);
  });
});
