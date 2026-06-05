import { useEffect, useMemo, useRef } from 'react';
import { useForm, useWatch, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { DialogOpenChangeHandler } from '@/features/modals/ControlPlaneModal';
import { usePromptStore } from '@/stores/prompt.store';
import { useAgentTasks } from '@/api/agents.queries';
import { useDeleteAgent, useUpsertAgent } from '@/api/agents.mutations';
import { cn } from '@/lib/utils';
import type { Agent } from '@/types/api';
import { AgentFormFields } from './AgentFormFields';
import type { FolderPickerRequest } from './TaskSourceSelect';
import { DEFAULT_AGENT_FORM_VALUES, agentFormSchema, buildAgentPayload, defaultCliCommand, type AgentFormValues } from './agent-form.schema';

type AgentFormProps = {
  open: boolean;
  selectedAgent: Agent | null;
  selectedAgentId: string;
  onOpenChange: DialogOpenChangeHandler;
  onSelectAgent: (id: string) => void;
  onOpenFolderPicker: (args: FolderPickerRequest) => void;
  onOpenTaskDetail: (taskId: string) => void;
  className?: string;
};

export function AgentForm({
  open,
  selectedAgent,
  selectedAgentId,
  onOpenChange,
  onSelectAgent,
  onOpenFolderPicker,
  onOpenTaskDetail,
  className,
}: AgentFormProps) {
  const promptDraft = usePromptStore((state) => state.promptDraft);
  const setPromptDraft = usePromptStore((state) => state.internal_setPromptDraft);
  const upsertAgent = useUpsertAgent();
  const deleteAgent = useDeleteAgent();
  const form = useForm<AgentFormValues>({
    resolver: zodResolver(agentFormSchema) as Resolver<AgentFormValues>,
    defaultValues: DEFAULT_AGENT_FORM_VALUES,
    mode: 'onChange',
  });
  const watchValues = useWatch({ control: form.control });
  const lastGeneratedCliCommand = useRef('');

  useEffect(() => {
    if (!open) return;

    if (selectedAgent) {
      const runtime = selectedAgent.runtime as {
        working_dir?: string;
        run_without_tasks?: boolean;
        env?: Record<string, unknown>;
      } | undefined;
      const taskSource = selectedAgent.task_source as Record<string, unknown> | undefined;
      const taskSourceStates = (taskSource?.states as Record<string, unknown>) ?? {};
      const launchd = selectedAgent.launchd as Record<string, unknown> | undefined;
      const cliTool = ((selectedAgent as Agent & { cli_tool?: AgentFormValues['cliTool'] }).cli_tool)
        ?? (runtime?.env?.AGENT_CLI_TOOL as AgentFormValues['cliTool'])
        ?? 'codex';
      const cliCommand = ((selectedAgent as Agent & { cli_command?: string }).cli_command)
        ?? (runtime?.env?.AGENT_CLI_COMMAND as string)
        ?? defaultCliCommand(cliTool, selectedAgent.model ?? '');

      form.reset({
        id: selectedAgent.id,
        role: selectedAgent.role ?? '',
        provider: (selectedAgent.provider as AgentFormValues['provider']) ?? 'cli',
        model: selectedAgent.model ?? '',
        instruction: selectedAgent.instruction ?? promptDraft ?? '',
        runWithoutTasks: Boolean(runtime?.run_without_tasks),
        cliTool,
        cliCommand,
        taskSourceType: (taskSource?.type as AgentFormValues['taskSourceType']) ?? 'local',
        taskSourceLocal: (taskSource?.path as string) ?? '',
        taskSourceGithub: (taskSource?.repo as string) ?? '',
        githubToken: (taskSource?.token as string) ?? '',
        githubTrigger: Array.isArray(taskSourceStates.trigger) ? (taskSourceStates.trigger as string[]).join(', ') : '',
        githubInProgress: (taskSourceStates.in_progress as string) ?? '',
        githubNextState: (taskSourceStates.next_state as string) ?? '',
        githubDoneLabel: (taskSourceStates.done_label as string) ?? '',
        githubRequeueState: (taskSourceStates.requeue_state as string) ?? '',
        taskSourceLinear: (taskSource?.team as string) ?? '',
        linearApiKey: (taskSource?.api_key as string) ?? '',
        workingDir: runtime?.working_dir ?? '.',
        launchdMode: (launchd?.mode as AgentFormValues['launchdMode']) ?? 'daemon',
        startIntervalSeconds: Number(launchd?.start_interval ?? 0),
        labelPrefix: (launchd?.label_prefix as string) ?? 'com.agentctrl',
      });
      lastGeneratedCliCommand.current = cliCommand;
      return;
    }

    form.reset({
      ...DEFAULT_AGENT_FORM_VALUES,
      instruction: promptDraft,
    });
    lastGeneratedCliCommand.current = '';
  }, [form, open, promptDraft, selectedAgent]);

  useEffect(() => {
    if (!open) return;
    if (watchValues?.provider !== 'cli') return;

    const generated = defaultCliCommand(watchValues.cliTool ?? 'codex', watchValues.model ?? '');
    const current = form.getValues('cliCommand') || '';
    if (!current.trim() || current === lastGeneratedCliCommand.current) {
      form.setValue('cliCommand', generated, { shouldDirty: true, shouldTouch: true });
      lastGeneratedCliCommand.current = generated;
    }
  }, [form, open, watchValues?.cliTool, watchValues?.model, watchValues?.provider]);

  const selectedPreview = watchValues ?? DEFAULT_AGENT_FORM_VALUES;
  const agentTasks = useAgentTasks(selectedAgentId, selectedPreview.taskSourceType);
  const previewCommand = useMemo(
    () => selectedPreview.cliCommand || defaultCliCommand(selectedPreview.cliTool ?? 'codex', selectedPreview.model ?? ''),
    [selectedPreview.cliCommand, selectedPreview.cliTool, selectedPreview.model],
  );

  const handleSave = form.handleSubmit(async (values) => {
    const payload = buildAgentPayload(values);
    await upsertAgent.mutateAsync({ agent: payload, originalId: selectedAgent?.id ?? undefined });
    onSelectAgent(values.id);
    onOpenChange(false);
  });

  const handleDelete = async () => {
    if (!selectedAgentId) return;
    await deleteAgent.mutateAsync(selectedAgentId);
    onSelectAgent('');
    form.reset({
      ...DEFAULT_AGENT_FORM_VALUES,
      instruction: promptDraft,
    });
    lastGeneratedCliCommand.current = '';
  };

  return (
    <section className={cn('grid gap-4 rounded-lg border border-border bg-surface-low/80 p-4', className)}>
      <AgentFormFields
        form={form}
        promptDraft={promptDraft}
        onSaveDraft={() => setPromptDraft(form.getValues('instruction') || '')}
        onLoadDraft={() => form.setValue('instruction', promptDraft || '', { shouldDirty: true, shouldTouch: true })}
        onOpenFolderPicker={onOpenFolderPicker}
      />

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={handleSave} disabled={upsertAgent.isPending}>
          Save agent
        </Button>
        <Button type="button" variant="outline" onClick={handleDelete} disabled={!selectedAgentId || deleteAgent.isPending}>
          Delete
        </Button>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <section className="space-y-3 rounded-lg border border-border bg-surface-high/70 p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Live Preview</h3>
              <div className="mt-1 text-xs text-on-surface-muted">Current form values and generated command.</div>
            </div>
            <Badge tone="muted">{selectedPreview.provider?.toUpperCase() ?? 'CLI'}</Badge>
          </div>

          <div className="space-y-2 rounded border border-border bg-surface-low/70 p-3 text-xs text-on-surface-soft">
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-primary">{selectedPreview.id || 'new agent'}</div>
            <div>role: {selectedPreview.role || '-'}</div>
            <div>provider: {(selectedPreview.provider || 'cli').toUpperCase()}</div>
            <div>model: {selectedPreview.model || '-'}</div>
            <div className="break-all">command: {previewCommand}</div>
            <div>task source: {selectedPreview.taskSourceType}</div>
            <div>working dir: {selectedPreview.workingDir}</div>
          </div>
        </section>

        <section className="space-y-3 rounded-lg border border-border bg-surface-high/70 p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Tasks</h3>
              <div className="mt-1 text-xs text-on-surface-muted">Selected source for this agent.</div>
            </div>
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
        </section>
      </div>
    </section>
  );
}
