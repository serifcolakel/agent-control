import { Save, FolderOpen } from 'lucide-react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { TaskSourceSelect, type FolderPickerRequest } from './TaskSourceSelect';
import type { AgentFormValues } from './agent-form.schema';

type AgentFormFieldsProps = {
  form: UseFormReturn<AgentFormValues>;
  promptDraft: string;
  onSaveDraft: () => void;
  onLoadDraft: () => void;
  onOpenFolderPicker: (args: FolderPickerRequest) => void;
  className?: string;
};

export function AgentFormFields({ form, promptDraft, onSaveDraft, onLoadDraft, onOpenFolderPicker, className }: AgentFormFieldsProps) {
  const watchValues = useWatch({ control: form.control });

  return (
    <div className={cn('space-y-4', className)}>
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
          <ToggleGroup
            value={watchValues?.provider ?? 'cli'}
            onValueChange={(value) => form.setValue('provider', value, { shouldDirty: true, shouldTouch: true })}
            options={[
              { value: 'cli', label: 'cli' },
              { value: 'noop', label: 'noop' },
              { value: 'claude', label: 'claude' },
              { value: 'openai', label: 'openai' },
            ]}
          />
        </div>
        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Model</label>
          <Input {...form.register('model')} />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Prompt</label>
          <Textarea rows={8} {...form.register('instruction')} className="min-h-40" />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onSaveDraft}>
              <Save size={12} />
              Save draft
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onLoadDraft}>
              <FolderOpen size={12} />
              Load draft
            </Button>
            {promptDraft ? <div className="flex items-center text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Draft ready</div> : null}
          </div>
        </div>
        <label className="sm:col-span-2 flex items-start gap-3 rounded-md border border-border bg-surface-low/60 px-3 py-2 text-xs text-on-surface">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 rounded border-border bg-surface"
            {...form.register('runWithoutTasks')}
          />
          <span>
            <span className="block font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Run Without Tasks</span>
            <span className="mt-1 block text-xs text-on-surface-soft">
              Enable autonomous prompt cycle on empty queue.
            </span>
          </span>
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">CLI Tool</label>
          <ToggleGroup
            value={watchValues?.cliTool ?? 'codex'}
            onValueChange={(value) => form.setValue('cliTool', value, { shouldDirty: true, shouldTouch: true })}
            options={[
              { value: 'codex', label: 'codex' },
              { value: 'claude', label: 'claude' },
              { value: 'gemini', label: 'gemini' },
              { value: 'opencode', label: 'opencode' },
            ]}
          />
        </div>
        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">CLI Command</label>
          <Input {...form.register('cliCommand')} />
        </div>

        <TaskSourceSelect form={form} onOpenFolderPicker={onOpenFolderPicker} className="sm:col-span-2" />

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Launchd Mode</label>
          <ToggleGroup
            value={watchValues?.launchdMode ?? 'daemon'}
            onValueChange={(value) => form.setValue('launchdMode', value, { shouldDirty: true, shouldTouch: true })}
            options={[
              { value: 'daemon', label: 'daemon' },
              { value: 'job', label: 'job' },
            ]}
          />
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
    </div>
  );
}
