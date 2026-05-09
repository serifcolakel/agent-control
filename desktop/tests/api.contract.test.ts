import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { apiRequest } from '@/api/client';
import { runtimeInspectorQueryOptions, settingsQueryOptions } from '@/api/settings.queries';
import { secretsQueryOptions } from '@/api/secrets.queries';
import {
  gitStatusQueryOptions,
  nativeServicesQueryOptions,
  systemBatteryQueryOptions,
  systemCpuQueryOptions,
  systemInfoQueryOptions,
  systemMemQueryOptions,
} from '@/api/system.queries';
import { testNotificationMutationOptions } from '@/api/system.mutations';
import {
  fsDirsResponseSchema,
  runtimeInspectorResponseSchema,
} from '@/types/api';
import {
  gitStatusResponseSchema,
  metricResponseSchema,
  nativeServicesResponseSchema,
  systemInfoResponseSchema,
} from '@/types/system';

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

describe('API contracts', () => {
  it('keeps sidecar HTTP endpoint shapes stable', async () => {
    const settings = { items: { TARGET_REPO_DIR: '/workspace/agent-ctrl' } };
    const secrets = { items: { OPENAI_API_KEY: 'sk-test', TELEGRAM_BOT_TOKEN: 'secret' } };
    const inspector = {
      items: [
        {
          id: 'alpha',
          db_path: '/tmp/state.db',
          lock_path: '/tmp/.lock',
          db: {
            exists: true,
            tables: { events: 3 },
            last_events: [],
          },
          lock: {
            exists: true,
            content: 'locked',
          },
        },
      ],
    };

    invoke.mockImplementation(async (command: string, args?: { reveal?: boolean }) => {
      if (command === 'get_settings') return settings;
      if (command === 'get_secrets') {
        return args?.reveal ? secrets : { items: { TELEGRAM_BOT_TOKEN: '********' } };
      }
      if (command === 'get_sidecar_port') return 8080;
      throw new Error(`unexpected invoke: ${command}`);
    });

    server.use(
      http.get('http://127.0.0.1:8080/api/runtime-inspector', () => HttpResponse.json(inspector)),
      http.get('http://127.0.0.1:8080/api/fs/dirs', () =>
        HttpResponse.json({
          path: '/workspace/agent-ctrl',
          root: '/workspace',
          parent: '/workspace',
          items: [],
        }),
      ),
    );

    await expect(settingsQueryOptions().queryFn()).resolves.toEqual(settings);
    await expect(secretsQueryOptions(false).queryFn()).resolves.toEqual({
      items: { TELEGRAM_BOT_TOKEN: '********' },
    });
    await expect(secretsQueryOptions(true).queryFn()).resolves.toEqual(secrets);
    await expect(runtimeInspectorQueryOptions(false).enabled).toBe(false);
    await expect(apiRequest('/api/runtime-inspector', runtimeInspectorResponseSchema)).resolves.toEqual(inspector);
    await expect(apiRequest('/api/fs/dirs', fsDirsResponseSchema)).resolves.toEqual({
      path: '/workspace/agent-ctrl',
      root: '/workspace',
      parent: '/workspace',
      items: [],
    });
  });

  it('keeps system command contracts stable', async () => {
    invoke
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

    expect(invoke).toHaveBeenLastCalledWith('test_notification', {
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
