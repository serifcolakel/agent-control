import { describe, expect, it } from 'vitest';
import { buildAgentPayload, DEFAULT_AGENT_FORM_VALUES } from '@/features/forms/agent-form.schema';

describe('buildAgentPayload', () => {
  it('persists run_without_tasks in runtime config', () => {
    const payload = buildAgentPayload({
      ...DEFAULT_AGENT_FORM_VALUES,
      id: 'rust-dev',
      role: 'Rust Dev',
      cliCommand: '/bin/cat {prompt_file} | codex exec -',
      runWithoutTasks: true,
    });

    expect(payload.runtime?.run_without_tasks).toBe(true);
  });
});
