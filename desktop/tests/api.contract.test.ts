import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentTasksQueryOptions, agentPromptQueryOptions, agentsQueryOptions } from '@/api/agents.queries';
import { agentActionMutationOptions } from '@/api/agents.mutations';
import { fsDirsQueryOptions } from '@/api/fs.queries';
import { promptLibraryQueryOptions } from '@/api/prompts.queries';
import { secretsQueryOptions } from '@/api/secrets.queries';
import { runtimeInspectorQueryOptions, settingsQueryOptions } from '@/api/settings.queries';
import { testNotificationMutationOptions } from '@/api/system.mutations';
import {
  fsDirsResponseSchema,
  actionResponseSchema,
  promptLibraryResponseSchema,
  runtimeInspectorResponseSchema,
  secretsResponseSchema,
  settingsResponseSchema,
  tasksResponseSchema,
} from '@/types/api';
import {
  gitStatusQueryOptions,
  nativeServicesQueryOptions,
  systemBatteryQueryOptions,
  systemCpuQueryOptions,
  systemInfoQueryOptions,
  systemMemQueryOptions,
} from '@/api/system.queries';
import {
  gitStatusResponseSchema,
  metricResponseSchema,
  nativeServicesResponseSchema,
  systemInfoResponseSchema,
} from '@/types/system';

const mockInvoke = vi.hoisted(() => vi.fn());

vi.mock('@tauri-apps/api/core', () => ({
  invoke: mockInvoke,
}));

beforeEach(() => {
  mockInvoke.mockReset();
});

describe('API contracts', () => {
  it('keeps command and schema shapes stable', async () => {
    mockInvoke
      .mockResolvedValueOnce({ items: { TARGET_REPO_DIR: '/workspace/agent-ctrl' } })
      .mockResolvedValueOnce({ items: { TELEGRAM_BOT_TOKEN: '********' } })
      .mockResolvedValueOnce({ items: { TELEGRAM_BOT_TOKEN: 'secret' } })
      .mockResolvedValueOnce({
        items: [
          {
            id: 'alpha',
            db_path: '/tmp/state.db',
            lock_path: '/tmp/.lock',
            db: {
              exists: true,
              tables: { runs: 3, agent_events: 2 },
              last_events: [],
            },
            lock: {
              exists: true,
              content: 'locked',
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        items: [
          {
            name: 'prompt.md',
            path: '/workspace/agent-ctrl/engine/prompts/prompt.md',
            content: '# prompt',
          },
        ],
      })
      .mockResolvedValueOnce({
        path: '/workspace/agent-ctrl',
        root: '/workspace/agent-ctrl',
        parent: '/workspace',
        items: [{ name: 'desktop', path: '/workspace/agent-ctrl/desktop', is_dir: true }],
      })
      .mockResolvedValueOnce({
        source: 'local',
        items: [
          {
            id: 'task-1',
            title: 'task 1',
            state: 'local',
            path: '/workspace/agent-ctrl/data/agents/alpha/tasks/task-1.md',
          },
        ],
      })
      .mockResolvedValueOnce({
        id: 'alpha',
        prompt: 'hello',
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 'alpha',
            role: 'Alpha',
          },
        ],
      })
      .mockResolvedValueOnce({ ok: true });
    mockInvoke.mockResolvedValueOnce({ ok: true });

    await expect(settingsQueryOptions().queryFn()).resolves.toEqual({
      items: { TARGET_REPO_DIR: '/workspace/agent-ctrl' },
    });
    await expect(secretsQueryOptions(false).queryFn()).resolves.toEqual({
      items: { TELEGRAM_BOT_TOKEN: '********' },
    });
    await expect(secretsQueryOptions(true).queryFn()).resolves.toEqual({
      items: { TELEGRAM_BOT_TOKEN: 'secret' },
    });
    await expect(runtimeInspectorQueryOptions().queryFn()).resolves.toEqual({
      items: [
        {
          id: 'alpha',
          db_path: '/tmp/state.db',
          lock_path: '/tmp/.lock',
          db: {
            exists: true,
            tables: { runs: 3, agent_events: 2 },
            last_events: [],
          },
          lock: {
            exists: true,
            content: 'locked',
          },
        },
      ],
    });
    await expect(promptLibraryQueryOptions().queryFn()).resolves.toEqual({
      items: [
        {
          name: 'prompt.md',
          path: '/workspace/agent-ctrl/engine/prompts/prompt.md',
          content: '# prompt',
        },
      ],
    });
    await expect(fsDirsQueryOptions('/workspace/agent-ctrl').queryFn()).resolves.toEqual({
      path: '/workspace/agent-ctrl',
      root: '/workspace/agent-ctrl',
      parent: '/workspace',
      items: [{ name: 'desktop', path: '/workspace/agent-ctrl/desktop', is_dir: true }],
    });
    await expect(agentTasksQueryOptions('alpha', 'local').queryFn()).resolves.toEqual({
      source: 'local',
      items: [
        {
          id: 'task-1',
          title: 'task 1',
          state: 'local',
          path: '/workspace/agent-ctrl/data/agents/alpha/tasks/task-1.md',
        },
      ],
    });
    await expect(agentPromptQueryOptions('alpha').queryFn()).resolves.toEqual({
      id: 'alpha',
      prompt: 'hello',
    });
    await expect(agentsQueryOptions().queryFn()).resolves.toEqual({
      items: [{ id: 'alpha', role: 'Alpha' }],
    });
    await expect(agentActionMutationOptions().mutationFn({ id: 'alpha', action: 'restart' })).resolves.toEqual({
      ok: true,
    });
    await expect(
      testNotificationMutationOptions().mutationFn({
        message: 'ping',
        telegram_bot_token: 'token',
        telegram_chat_id: 'chat',
      }),
    ).resolves.toEqual({ ok: true });

    expect(mockInvoke).toHaveBeenNthCalledWith(1, 'get_settings');
    expect(mockInvoke).toHaveBeenNthCalledWith(2, 'get_secrets', { reveal: false });
    expect(mockInvoke).toHaveBeenNthCalledWith(3, 'get_secrets', { reveal: true });
    expect(mockInvoke).toHaveBeenNthCalledWith(4, 'runtime_inspector');
    expect(mockInvoke).toHaveBeenNthCalledWith(5, 'prompt_library');
    expect(mockInvoke).toHaveBeenNthCalledWith(6, 'list_directories', { path: '/workspace/agent-ctrl' });
    expect(mockInvoke).toHaveBeenNthCalledWith(7, 'list_tasks', { id: 'alpha', source: 'local' });
    expect(mockInvoke).toHaveBeenNthCalledWith(8, 'get_agent_prompt', { id: 'alpha' });
    expect(mockInvoke).toHaveBeenNthCalledWith(9, 'list_agents');
    expect(mockInvoke).toHaveBeenNthCalledWith(10, 'agent_action', { id: 'alpha', action: 'restart' });
    expect(mockInvoke).toHaveBeenNthCalledWith(11, 'test_notification', {
      message: 'ping',
      telegram_bot_token: 'token',
      telegram_chat_id: 'chat',
    });

    expect(settingsResponseSchema.parse({ items: { A: '1' } })).toEqual({ items: { A: '1' } });
    expect(secretsResponseSchema.parse({ items: { A: '1' } })).toEqual({ items: { A: '1' } });
    expect(runtimeInspectorResponseSchema.parse({ items: [] })).toEqual({ items: [] });
    expect(promptLibraryResponseSchema.parse({ items: [] })).toEqual({ items: [] });
    expect(fsDirsResponseSchema.parse({
      path: '/workspace',
      root: '/workspace',
      parent: null,
      items: [],
    })).toEqual({
      path: '/workspace',
      root: '/workspace',
      parent: null,
      items: [],
    });
    expect(actionResponseSchema.parse({ ok: true })).toEqual({ ok: true });
    expect(tasksResponseSchema.parse({ source: 'local', items: [] })).toEqual({ source: 'local', items: [] });
  });

  it('keeps system command contracts stable', async () => {
    mockInvoke
      .mockResolvedValueOnce({
        percent: 42,
        label: 'CPU',
        detail: '42%',
        available: true,
      })
      .mockResolvedValueOnce({
        percent: 55,
        label: 'RAM',
        detail: '55%',
        available: true,
      })
      .mockResolvedValueOnce({
        percent: 12,
        label: 'Battery',
        detail: '12%',
        available: false,
      })
      .mockResolvedValueOnce({
        branch: 'feature/tauri-migrations',
        changed_files: ['desktop/src/api/system.queries.ts'],
      })
      .mockResolvedValueOnce({
        adapter: 'launchd',
        items: [{ name: 'agent-ctrl', pid: 1234, status: 'running' }],
      })
      .mockResolvedValueOnce({
        cpu_pct: 42,
        ram_pct: 55,
        opencode_active: true,
        native_service_adapter: 'launchd',
        processes: [],
        native_services: [],
      })
      .mockResolvedValueOnce({ ok: true });

    await expect(systemCpuQueryOptions().queryFn()).resolves.toEqual({
      percent: 42,
      label: 'CPU',
      detail: '42%',
      available: true,
    });
    await expect(systemMemQueryOptions().queryFn()).resolves.toEqual({
      percent: 55,
      label: 'RAM',
      detail: '55%',
      available: true,
    });
    await expect(systemBatteryQueryOptions().queryFn()).resolves.toEqual({
      percent: 12,
      label: 'Battery',
      detail: '12%',
      available: false,
    });
    await expect(gitStatusQueryOptions().queryFn()).resolves.toEqual({
      branch: 'feature/tauri-migrations',
      changed_files: ['desktop/src/api/system.queries.ts'],
    });
    await expect(nativeServicesQueryOptions().queryFn()).resolves.toEqual({
      adapter: 'launchd',
      items: [{ name: 'agent-ctrl', pid: 1234, status: 'running' }],
    });
    await expect(systemInfoQueryOptions().queryFn()).resolves.toEqual({
      cpu_pct: 42,
      ram_pct: 55,
      opencode_active: true,
      native_service_adapter: 'launchd',
      processes: [],
      native_services: [],
    });
    await expect(
      testNotificationMutationOptions().mutationFn({
        message: 'ping',
        telegram_bot_token: 'token',
        telegram_chat_id: 'chat',
      }),
    ).resolves.toEqual({ ok: true });

    expect(mockInvoke).toHaveBeenLastCalledWith('test_notification', {
      message: 'ping',
      telegram_bot_token: 'token',
      telegram_chat_id: 'chat',
    });

    expect(metricResponseSchema.parse({
      percent: 1,
      label: 'x',
      detail: 'x',
      available: true,
    })).toEqual({
      percent: 1,
      label: 'x',
      detail: 'x',
      available: true,
    });
    expect(gitStatusResponseSchema.parse({
      branch: 'main',
      changed_files: [],
    })).toEqual({ branch: 'main', changed_files: [] });
    expect(nativeServicesResponseSchema.parse({
      adapter: 'launchd',
      items: [],
    })).toEqual({ adapter: 'launchd', items: [] });
    expect(systemInfoResponseSchema.parse({
      cpu_pct: 1,
      ram_pct: 2,
      opencode_active: false,
      native_service_adapter: 'launchd',
      processes: [],
      native_services: [],
    })).toEqual({
      cpu_pct: 1,
      ram_pct: 2,
      opencode_active: false,
      native_service_adapter: 'launchd',
      processes: [],
      native_services: [],
    });
  });
});
