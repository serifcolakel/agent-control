import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());

    if (!url.pathname.startsWith('/api/')) {
      await route.continue();
      return;
    }

    if (url.pathname === '/api/stream') {
      await route.fulfill({
        status: 200,
        headers: {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
        },
        body: 'data: []\n\n',
      });
      return;
    }

    if (url.pathname === '/api/agents' && route.request().method() === 'GET') {
      await route.fulfill({
        json: {
          items: [
            {
              id: 'alpha',
              role: 'Lead agent',
              provider: 'cli',
            },
          ],
        },
      });
      return;
    }

    if (url.pathname === '/api/agents/alpha/tasks') {
      await route.fulfill({
        json: {
          items: [
            {
              id: 'task-1',
              title: 'Verify folder picker',
              state: 'Open',
            },
          ],
        },
      });
      return;
    }

    if (url.pathname === '/api/settings') {
      await route.fulfill({ json: { items: { TELEGRAM_CHAT_ID: 'demo-chat' } } });
      return;
    }

    if (url.pathname === '/api/secrets') {
      await route.fulfill({ json: { items: { TELEGRAM_BOT_TOKEN: 'hidden' } } });
      return;
    }

    if (url.pathname === '/api/runtime-inspector') {
      await route.fulfill({ json: { items: [] } });
      return;
    }

    if (url.pathname === '/api/prompts') {
      await route.fulfill({
        json: {
          items: [
            {
              name: 'Base prompt',
              path: '/prompts/base.md',
              content: 'Be precise and minimal.',
            },
          ],
        },
      });
      return;
    }

    if (url.pathname === '/api/fs/dirs') {
      await route.fulfill({
        json: {
          path: '/workspace/agent-ctrl',
          root: '/workspace',
          parent: '/workspace',
          items: [
            {
              name: 'src',
              path: '/workspace/agent-ctrl/src',
              is_dir: true,
            },
            {
              name: 'README.md',
              path: '/workspace/agent-ctrl/README.md',
              is_dir: false,
            },
          ],
        },
      });
      return;
    }

    await route.fulfill({ json: { ok: true } });
  });

  await page.goto('/');
});

test('header buttons open their dialogs and folder picker returns a path', async ({ page }) => {
  const headerButtons = page.locator('header button');

  await expect(page.getByRole('dialog', { name: 'Agent Control Plane' })).toBeHidden();

  await headerButtons.nth(1).dispatchEvent('click');
  await expect(page.getByRole('dialog', { name: 'Agent Control Plane' })).toBeVisible();

  await headerButtons.nth(2).dispatchEvent('click');
  await expect(page.getByRole('dialog', { name: 'Configuration' })).toBeVisible();

  await headerButtons.nth(3).dispatchEvent('click');
  await expect(page.getByRole('dialog', { name: 'Prompt Editor' })).toBeVisible();

  await headerButtons.nth(4).dispatchEvent('click');
  await expect(page.getByRole('dialog', { name: 'Runtime Inspector' })).toBeVisible();

  await headerButtons.nth(1).dispatchEvent('click');
  await page.getByLabel('Open working directory picker').dispatchEvent('click');
  await expect(page.getByRole('dialog', { name: 'Folder Picker' })).toBeVisible();

  await expect(page.getByRole('button', { name: 'Use Path' })).toBeEnabled();
  await page.getByRole('button', { name: 'Use Path' }).click();

  await expect(page.getByRole('dialog', { name: 'Folder Picker' })).toBeHidden();
  await expect(page.getByLabel('Working Dir', { exact: true })).toHaveValue('/workspace/agent-ctrl');
});
