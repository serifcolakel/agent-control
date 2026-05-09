import { FolderOpen } from 'lucide-react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ToggleGroup } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import type { AgentFormValues } from './agent-form.schema';

export type FolderPickerRequest = {
  target: 'working' | 'task';
  startPath: string;
  onSelect: (path: string) => void;
};

type TaskSourceSelectProps = {
  form: UseFormReturn<AgentFormValues>;
  onOpenFolderPicker: (args: FolderPickerRequest) => void;
  className?: string;
};

export function TaskSourceSelect({ form, onOpenFolderPicker, className }: TaskSourceSelectProps) {
  const taskSourceType = useWatch({ control: form.control, name: 'taskSourceType' });
  const workingDir = useWatch({ control: form.control, name: 'workingDir' });
  const taskSourceLocal = useWatch({ control: form.control, name: 'taskSourceLocal' });

  return (
    <section className={cn('space-y-3', className)}>
      <div>
        <div className="mb-1 text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Task Source</div>
        <ToggleGroup
          value={taskSourceType ?? 'local'}
          onValueChange={(value) => form.setValue('taskSourceType', value, { shouldDirty: true, shouldTouch: true })}
          options={[
            { value: 'local', label: 'local' },
            { value: 'github', label: 'github' },
            { value: 'linear', label: 'linear' },
          ]}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Working Dir</label>
          <div className="flex gap-2">
            <Input aria-label="Working Dir" {...form.register('workingDir')} />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Open working directory picker"
              onClick={() =>
                onOpenFolderPicker({
                  target: 'working',
                  startPath: workingDir || '.',
                  onSelect: (path) => form.setValue('workingDir', path, { shouldDirty: true, shouldTouch: true }),
                })
              }
            >
              <FolderOpen size={12} />
            </Button>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Task Source Folder</label>
          <div className="flex gap-2">
            <Input
              aria-label="Task Source Folder"
              value={taskSourceType === 'local' ? taskSourceLocal ?? '' : ''}
              onChange={(event) => form.setValue('taskSourceLocal', event.target.value, { shouldDirty: true, shouldTouch: true })}
              disabled={taskSourceType !== 'local'}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Open task folder picker"
              disabled={taskSourceType !== 'local'}
              onClick={() =>
                onOpenFolderPicker({
                  target: 'task',
                  startPath: taskSourceLocal || '.',
                  onSelect: (path) => form.setValue('taskSourceLocal', path, { shouldDirty: true, shouldTouch: true }),
                })
              }
            >
              <FolderOpen size={12} />
            </Button>
          </div>
        </div>

        {taskSourceType === 'github' && (
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">GitHub Repo</label>
            <Input {...form.register('taskSourceGithub')} />
          </div>
        )}

        {taskSourceType === 'linear' && (
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Linear Team</label>
            <Input {...form.register('taskSourceLinear')} />
          </div>
        )}
      </div>
    </section>
  );
}
