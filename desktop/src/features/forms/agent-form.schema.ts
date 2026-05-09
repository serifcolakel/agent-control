import { z } from 'zod';
import type { Agent } from '@/types/api';

export const agentFormSchema = z.object({
  id: z.string().min(1, 'Agent id is required'),
  role: z.string().optional(),
  provider: z.enum(['cli', 'noop', 'claude', 'openai']).default('cli'),
  model: z.string().optional(),
  instruction: z.string().optional(),
  cliTool: z.enum(['codex', 'claude', 'gemini', 'opencode']).default('codex'),
  cliCommand: z.string().min(1, 'CLI command is required'),
  taskSourceType: z.enum(['local', 'github', 'linear']).default('local'),
  taskSourceLocal: z.string().optional(),
  taskSourceGithub: z.string().optional(),
  taskSourceLinear: z.string().optional(),
  workingDir: z.string().min(1),
  pythonBin: z.string().min(1),
  runnerPath: z.string().optional(),
  launchdMode: z.enum(['daemon', 'job']).default('daemon'),
  startIntervalSeconds: z.coerce.number().int().min(0).default(0),
  labelPrefix: z.string().min(1),
});

export type AgentFormValues = z.infer<typeof agentFormSchema>;

export const DEFAULT_AGENT_FORM_VALUES: AgentFormValues = {
  id: '',
  role: '',
  provider: 'cli',
  model: '',
  instruction: '',
  cliTool: 'codex',
  cliCommand: '',
  taskSourceType: 'local',
  taskSourceLocal: '',
  taskSourceGithub: '',
  taskSourceLinear: '',
  workingDir: '.',
  pythonBin: '/usr/bin/python3',
  runnerPath: '',
  launchdMode: 'daemon',
  startIntervalSeconds: 0,
  labelPrefix: 'com.agentctrl',
};

export function defaultCliCommand(tool: AgentFormValues['cliTool'], model: string) {
  const trimmedModel = model.trim();
  const modelArg = trimmedModel ? `-m ${trimmedModel}` : '';

  if (tool === 'opencode') {
    return '/opt/homebrew/bin/opencode run "$(/bin/cat {prompt_file})" --pure --dangerously-skip-permissions';
  }

  if (tool === 'claude') {
    return `claude --print ${modelArg} --dangerously-skip-permissions "$(cat {prompt_file})"`
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  if (tool === 'gemini') {
    return `gemini ${modelArg} -p "$(cat {prompt_file})"`
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  return `/bin/cat {prompt_file} | /Users/serifcolakel/.nvm/versions/node/v23.3.0/bin/codex exec ${modelArg || '-m {model}'} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -`;
}

export function buildAgentPayload(values: AgentFormValues): Agent {
  const taskSource: Record<string, unknown> = { type: values.taskSourceType };
  if (values.taskSourceType === 'local' && values.taskSourceLocal) taskSource.path = values.taskSourceLocal;
  if (values.taskSourceType === 'github' && values.taskSourceGithub) taskSource.repo = values.taskSourceGithub;
  if (values.taskSourceType === 'linear' && values.taskSourceLinear) taskSource.team = values.taskSourceLinear;
  const states: Record<string, unknown> =
    values.taskSourceType === 'github'
      ? {
          trigger: ['po-ready'],
          in_progress: 'dev-in-progress',
          next_state: 'dev-done',
          done_label: 'dev-done',
          requeue_state: 'po-ready',
        }
      : {};

  return {
    id: values.id,
    role: values.role || undefined,
    provider: values.provider,
    model: values.model || undefined,
    instruction: values.instruction || undefined,
    prompt: values.instruction || undefined,
    runtime: {
      working_dir: values.workingDir,
      python_bin: values.pythonBin,
      ...(values.runnerPath ? { runner_path: values.runnerPath } : {}),
      db: `data/agents/${values.id || 'agent'}/state.db`,
      lock: `data/agents/${values.id || 'agent'}/.run.lock`,
      log: `data/agents/${values.id || 'agent'}/${values.id || 'agent'}.log`,
      runner_path: values.runnerPath || 'runner.py',
    },
    task_source: taskSource,
    launchd: {
      mode: values.launchdMode,
      label_prefix: values.labelPrefix,
      start_interval: values.launchdMode === 'job' ? values.startIntervalSeconds : 0,
      keep_alive: values.launchdMode === 'daemon',
    },
    start_interval_seconds: values.launchdMode === 'job' ? values.startIntervalSeconds : 0,
    states,
    rooms: {},
    cli_tool: values.cliTool,
    cli_command: values.cliCommand,
  } as unknown as Agent;
}
