// @vitest-environment jsdom
import React from 'react';
import { act } from 'react-dom/test-utils';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigModal } from '@/features/modals/ConfigModal';

const settingsRefetch = vi.fn(async () => undefined);
const secretsRefetch = vi.fn(async () => undefined);
const updateSettingsMutate = vi.fn(async (items: Record<string, string>) => ({ ok: true, items }));
const updateSecretsMutate = vi.fn(async (items: Record<string, string>) => ({ ok: true }));
const testNotificationMutate = vi.fn(async () => ({ ok: true }));
const openInspector = vi.fn();
const settingsData = { items: { TARGET_REPO_DIR: '/workspace/agent-ctrl', CUSTOM_SETTING: 'value' } };
const revealedSecretsData = { items: { OPENAI_API_KEY: 'sk-test', TELEGRAM_CHAT_ID: '12345' } };
const runtimeInspectorData = { items: [] };

vi.mock('@/api/settings.queries', () => ({
  useSettings: () => ({
    data: settingsData,
    refetch: settingsRefetch,
    isFetching: false,
  }),
  useRuntimeInspector: () => ({
    data: runtimeInspectorData,
    isFetching: false,
  }),
}));

vi.mock('@/api/secrets.queries', () => ({
  useSecrets: (reveal: boolean) => ({
    data: reveal ? revealedSecretsData : undefined,
    refetch: secretsRefetch,
    isFetching: false,
  }),
}));

vi.mock('@/api/settings.mutations', () => ({
  useUpdateSettings: () => ({
    mutateAsync: updateSettingsMutate,
    isPending: false,
  }),
  useUpdateSecrets: () => ({
    mutateAsync: updateSecretsMutate,
    isPending: false,
  }),
}));

vi.mock('@/api/system.mutations', () => ({
  useTestNotification: () => ({
    mutateAsync: testNotificationMutate,
    isPending: false,
  }),
}));

vi.mock('@/features/inspector/RuntimeInspectorInline', () => ({
  RuntimeInspectorInline: ({ onOpenInspector }: { onOpenInspector: () => void }) => (
    <button type="button" onClick={onOpenInspector}>
      Open Inspector Inline
    </button>
  ),
}));

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div data-testid="dialog-root">{children}</div> : null,
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  vi.clearAllMocks();
});

async function renderModal() {
  await act(async () => {
    root.render(
      <ConfigModal
        open
        onOpenChange={vi.fn()}
        onOpenInspector={openInspector}
      />,
    );
  });

  await act(async () => {
    await Promise.resolve();
  });
}

async function clickButton(labelFragment: string) {
  const button = Array.from(container.querySelectorAll('button')).find((item) =>
    item.textContent?.includes(labelFragment),
  );

  expect(button, `button containing "${labelFragment}"`).toBeTruthy();

  await act(async () => {
    button?.click();
    await Promise.resolve();
  });
}

describe('ConfigModal integration', () => {
  it('loads runtime config, reveals secrets, and calls the notification action', async () => {
    await renderModal();

    expect(container.textContent).toContain('Configuration');
    expect(container.textContent).toContain('Runtime Settings');
    expect(container.textContent).toContain('Add setting');

    await clickButton('Load');
    expect(settingsRefetch).toHaveBeenCalled();
    expect(secretsRefetch).toHaveBeenCalled();
    expect(container.textContent).toContain('Runtime config loaded');

    await clickButton('Reveal secrets');
    expect(container.textContent).toContain('Hide secrets');

    await clickButton('Test notify');
    expect(testNotificationMutate).toHaveBeenCalledWith({});
    expect(container.textContent).toContain('Notification sent');

    await clickButton('Save');
    expect(updateSettingsMutate).toHaveBeenCalledWith({
      AGENT_CTRL_GITHUB_REPO: '',
      AGENT_SKIP_PERMISSIONS: 'true',
      CUSTOM_SETTING: 'value',
      TARGET_REPO_DIR: '/workspace/agent-ctrl',
    });
    expect(updateSecretsMutate).toHaveBeenCalledWith({
      ANTHROPIC_API_KEY: '',
      GITHUB_TOKEN: '',
      LINEAR_API_KEY: '',
      OPENAI_API_KEY: 'sk-test',
      TELEGRAM_BOT_TOKEN: '',
      TELEGRAM_CHAT_ID: '12345',
    });
    expect(openInspector).not.toHaveBeenCalled();
  });
});
