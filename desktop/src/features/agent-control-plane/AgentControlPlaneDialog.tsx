import { useEffect, useMemo, useState } from 'react';
import { useForm, useWatch, type Resolver } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { FolderOpen, Plus, Save, Trash2 } from 'lucide-react';
import { useAgents, useAgentTasks } from '@/api/agents.queries';
import { useDeleteAgent, useUpsertAgent } from '@/api/agents.mutations';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { usePromptStore } from '@/stores/prompt.store';
import { cn } from '@/lib/utils';
import type { Agent } from '@/types/api';

const agentFormSchema = z.object({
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

type AgentFormValues = z.infer<typeof agentFormSchema>;

type AgentControlPlaneDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenFolderPicker: (args: { target: 'working' | 'task'; startPath: string; onSelect: (path: string) => void }) => void;
  onOpenTaskDetail: (taskId: string) => void;
};

const DEFAULT_VALUES: AgentFormValues = {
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

function defaultCliCommand(tool: AgentFormValues['cliTool'], model: string) {
  const m = model.trim();
  const modelArg = m ? `-m ${m}` : '';
  if (tool === 'opencode') return `/opt/homebrew/bin/opencode run "$(/bin/cat {prompt_file})" --pure --dangerously-skip-permissions`;
  if (tool === 'claude') return `claude --print ${modelArg} --dangerously-skip-permissions "$(cat {prompt_file})"`.replace(/\s{2,}/g, ' ').trim();
  if (tool === 'gemini') return `gemini ${modelArg} -p "$(cat {prompt_file})"`.replace(/\s{2,}/g, ' ').trim();
  return `/bin/cat {prompt_file} | /Users/serifcolakel/.nvm/versions/node/v23.3.0/bin/codex exec ${modelArg || '-m {model}'} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -`;
}

function buildPayload(values: AgentFormValues): Agent {
  const taskSource: Record<string, unknown> = { type: values.taskSourceType };
  if (values.taskSourceType === 'local' && values.taskSourceLocal) taskSource.path = values.taskSourceLocal;
  if (values.taskSourceType === 'github' && values.taskSourceGithub) taskSource.repo = values.taskSourceGithub;
  if (values.taskSourceType === 'linear' && values.taskSourceLinear) taskSource.team = values.taskSourceLinear;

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
    states: {},
    rooms: {},
    cli_tool: values.cliTool,
    cli_command: values.cliCommand,
  } as unknown as Agent;
}

export function AgentControlPlaneDialog({ open, onOpenChange, onOpenFolderPicker, onOpenTaskDetail }: AgentControlPlaneDialogProps) {
  const agentsQuery = useAgents();
  const agents = agentsQuery.data?.items ?? [];
  const promptDraft = usePromptStore((state) => state.promptDraft);
  const setPromptDraft = usePromptStore((state) => state.internal_setPromptDraft);
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const upsertAgent = useUpsertAgent();
  const deleteAgent = useDeleteAgent();

  const form = useForm<AgentFormValues>({
    resolver: zodResolver(agentFormSchema) as Resolver<AgentFormValues>,
    defaultValues: DEFAULT_VALUES,
    mode: 'onChange',
  });

  const watchValues = useWatch<AgentFormValues>({ control: form.control });
  const selectedAgent = useMemo(
    () => agents.find((item) => item.id === selectedAgentId) ?? null,
    [agents, selectedAgentId],
  );
  const agentTasks = useAgentTasks(selectedAgentId, watchValues?.taskSourceType);

  useEffect(() => {
    if (!open) return;
    if (selectedAgent) {
      const runtime = selectedAgent.runtime as {
        working_dir?: string;
        python_bin?: string;
        runner_path?: string;
        env?: Record<string, unknown>;
      } | undefined;
      const taskSource = selectedAgent.task_source as Record<string, unknown> | undefined;
      const launchd = selectedAgent.launchd as Record<string, unknown> | undefined;
      form.reset({
        id: selectedAgent.id,
        role: selectedAgent.role ?? '',
        provider: (selectedAgent.provider as AgentFormValues['provider']) ?? 'cli',
        model: selectedAgent.model ?? '',
        instruction: selectedAgent.instruction ?? promptDraft ?? '',
        cliTool: (runtime?.env?.AGENT_CLI_TOOL as AgentFormValues['cliTool']) ?? 'codex',
        cliCommand: (runtime?.env?.AGENT_CLI_COMMAND as string) ?? defaultCliCommand('codex', selectedAgent.model ?? ''),
        taskSourceType: (taskSource?.type as AgentFormValues['taskSourceType']) ?? 'local',
        taskSourceLocal: (taskSource?.path as string) ?? '',
        taskSourceGithub: (taskSource?.repo as string) ?? '',
        taskSourceLinear: (taskSource?.team as string) ?? '',
        workingDir: runtime?.working_dir ?? '.',
        pythonBin: runtime?.python_bin ?? '/usr/bin/python3',
        runnerPath: runtime?.runner_path ?? '',
        launchdMode: (launchd?.mode as AgentFormValues['launchdMode']) ?? 'daemon',
        startIntervalSeconds: Number(launchd?.start_interval ?? 0),
        labelPrefix: (launchd?.label_prefix as string) ?? 'com.agentctrl',
      });
    } else {
      form.reset({
        ...DEFAULT_VALUES,
        instruction: promptDraft,
      });
    }
  }, [form, open, promptDraft, selectedAgent]);

  useEffect(() => {
    if (!open) return;
    if (!selectedAgentId && agents.length > 0) {
      setSelectedAgentId(agents[0].id);
    }
  }, [agents, open, selectedAgentId]);

  useEffect(() => {
    if (watchValues?.provider !== 'cli') return;
    if (!watchValues.cliCommand?.trim()) {
      form.setValue('cliCommand', defaultCliCommand(watchValues.cliTool ?? 'codex', watchValues.model ?? ''));
    }
  }, [form, watchValues?.cliCommand, watchValues?.cliTool, watchValues?.model, watchValues?.provider]);

  const handleSave = form.handleSubmit(async (values) => {
    const payload = buildPayload(values);
    await upsertAgent.mutateAsync(payload);
    setSelectedAgentId(values.id);
    onOpenChange(false);
  });

  const handleDelete = async () => {
    if (!selectedAgentId) return;
    await deleteAgent.mutateAsync(selectedAgentId);
    setSelectedAgentId('');
    form.reset({ ...DEFAULT_VALUES, instruction: promptDraft });
  };

  const selectedPreview = watchValues ?? DEFAULT_VALUES;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[90vw]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <DialogTitle>Agent Control Plane</DialogTitle>
            <DialogDescription>Agent CRUD, live preview ve task source yönetimi.</DialogDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="muted">{agents.length} agents</Badge>
            <Button type="button" variant="outline" size="sm" onClick={() => {
              setSelectedAgentId('');
              form.reset({ ...DEFAULT_VALUES, instruction: promptDraft });
            }}>
              <Plus size={12} /> New
            </Button>
          </div>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-[240px_minmax(0,1fr)_360px]">
          <section className="rounded-lg border border-border bg-surface-low/80 p-4">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Agents</h3>
            <div className="mt-3 space-y-2">
              {agentsQuery.isLoading && <div className="text-xs text-on-surface-muted">loading agents...</div>}
              {!agentsQuery.isLoading && !agents.length && <div className="text-xs text-on-surface-muted">No agents found.</div>}
              {agents.map((agent) => (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => setSelectedAgentId(agent.id)}
                  className={cn(
                    'w-full rounded-md border p-3 text-left transition',
                    selectedAgentId === agent.id ? 'border-primary/50 bg-primary/10' : 'border-border bg-surface-high/70 hover:bg-surface-high',
                  )}
                >
                  <div className="font-mono text-xs uppercase tracking-[0.16em] text-on-surface">{agent.id}</div>
                  <div className="mt-1 text-[10px] text-on-surface-muted">{agent.role ?? 'agent'} · {(agent.provider ?? 'cli').toUpperCase()}</div>
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-4 rounded-lg border border-border bg-surface-low/80 p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Agent ID</label>
                <Input {...form.register('id')} />
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Role</label>
                <Input {...form.register('role')} />
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Provider</label>
                <select className="h-9 w-full rounded-md border border-input bg-surface-high px-3 py-2 font-mono text-xs" {...form.register('provider')}>
                  <option value="cli">cli</option>
                  <option value="noop">noop</option>
                  <option value="claude">claude</option>
                  <option value="openai">openai</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Model</label>
                <Input {...form.register('model')} />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Instruction</label>
                <Textarea rows={8} {...form.register('instruction')} className="min-h-40" />
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setPromptDraft(form.getValues('instruction') || '')}>
                    <Save size={12} /> Save draft
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => form.setValue('instruction', promptDraft || '')}>
                    <FolderOpen size={12} /> Load draft
                  </Button>
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">CLI Tool</label>
                <select className="h-9 w-full rounded-md border border-input bg-surface-high px-3 py-2 font-mono text-xs" {...form.register('cliTool')}>
                  <option value="codex">codex</option>
                  <option value="claude">claude</option>
                  <option value="gemini">gemini</option>
                  <option value="opencode">opencode</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">CLI Command</label>
                <Input {...form.register('cliCommand')} />
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Task Source</label>
                <select className="h-9 w-full rounded-md border border-input bg-surface-high px-3 py-2 font-mono text-xs" {...form.register('taskSourceType')}>
                  <option value="local">local</option>
                  <option value="github">github</option>
                  <option value="linear">linear</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Working Dir</label>
                  <div className="flex gap-2">
                    <Input aria-label="Working Dir" {...form.register('workingDir')} />
                    <Button
                      type="button"
                      variant="outline"
                    size="icon"
                    aria-label="Open working directory picker"
                    onClick={() => onOpenFolderPicker({ target: 'working', startPath: form.getValues('workingDir') || '.', onSelect: (path) => form.setValue('workingDir', path) })}
                  >
                    <FolderOpen size={12} />
                  </Button>
                </div>
              </div>
              {watchValues?.taskSourceType === 'local' && (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Local Task Folder</label>
                  <div className="flex gap-2">
                    <Input aria-label="Local Task Folder" {...form.register('taskSourceLocal')} />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Open task folder picker"
                      onClick={() => onOpenFolderPicker({ target: 'task', startPath: form.getValues('taskSourceLocal') || '.', onSelect: (path) => form.setValue('taskSourceLocal', path) })}
                    >
                      <FolderOpen size={12} />
                    </Button>
                  </div>
                </div>
              )}
              {watchValues?.taskSourceType === 'github' && (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">GitHub Repo</label>
                  <Input {...form.register('taskSourceGithub')} />
                </div>
              )}
              {watchValues?.taskSourceType === 'linear' && (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Linear Team</label>
                  <Input {...form.register('taskSourceLinear')} />
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Launchd Mode</label>
                <select className="h-9 w-full rounded-md border border-input bg-surface-high px-3 py-2 font-mono text-xs" {...form.register('launchdMode')}>
                  <option value="daemon">daemon</option>
                  <option value="job">job</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Start Interval</label>
                <Input type="number" min="0" {...form.register('startIntervalSeconds')} />
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Python Bin</label>
                <Input {...form.register('pythonBin')} />
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Runner Path</label>
                <Input {...form.register('runnerPath')} />
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Label Prefix</label>
                <Input {...form.register('labelPrefix')} />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={handleSave} disabled={upsertAgent.isPending}>
                <Save size={12} /> Save agent
              </Button>
              <Button type="button" variant="outline" onClick={handleDelete} disabled={!selectedAgentId || deleteAgent.isPending}>
                <Trash2 size={12} /> Delete
              </Button>
            </div>
          </section>

          <section className="space-y-4 rounded-lg border border-border bg-surface-low/80 p-4">
            <div>
              <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Live Preview</h3>
              <div className="mt-1 text-xs text-on-surface-muted">Current form values and selected task list.</div>
            </div>

            <div className="space-y-2 rounded border border-border bg-surface-high/70 p-3 text-xs text-on-surface-soft">
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-primary">{selectedPreview.id || 'new agent'}</div>
              <div>role: {selectedPreview.role || '-'}</div>
              <div>provider: {(selectedPreview.provider || 'cli').toUpperCase()}</div>
              <div>model: {selectedPreview.model || '-'}</div>
              <div className="break-all">command: {selectedPreview.cliCommand || defaultCliCommand(selectedPreview.cliTool ?? 'codex', selectedPreview.model || '')}</div>
              <div>task source: {selectedPreview.taskSourceType}</div>
              <div>working dir: {selectedPreview.workingDir}</div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Tasks</h4>
                <Badge tone="muted">{agentTasks.data?.items.length ?? 0}</Badge>
              </div>
              {agentTasks.isLoading && <div className="text-xs text-on-surface-muted">loading tasks...</div>}
              {!agentTasks.isLoading && !(agentTasks.data?.items.length ?? 0) && <div className="text-xs text-on-surface-muted">No tasks available.</div>}
              <div className="space-y-2">
                {agentTasks.data?.items.map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => onOpenTaskDetail(task.id)}
                    className="w-full rounded-md border border-border bg-surface-high/70 p-3 text-left transition hover:border-primary/40 hover:bg-surface-high"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="truncate font-mono text-xs uppercase tracking-[0.16em] text-on-surface">{task.id}</div>
                      <Badge tone="outline">{task.state ?? 'task'}</Badge>
                    </div>
                    <div className="mt-1 text-[10px] text-on-surface-muted">{(task.title ?? task.description ?? 'No description').slice(0, 120)}</div>
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
