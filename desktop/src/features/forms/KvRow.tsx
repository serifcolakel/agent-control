import { Lock, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export type KvEntry = {
  id: string;
  key: string;
  value: string;
  locked?: boolean;
};

type KvRowProps = {
  row: KvEntry;
  onChange: (row: KvEntry) => void;
  onDelete: () => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  valueType?: 'input' | 'textarea';
  valueDisabled?: boolean;
};

export function KvRow({
  row,
  onChange,
  onDelete,
  keyPlaceholder = 'KEY',
  valuePlaceholder = 'VALUE',
  valueType = 'input',
  valueDisabled = false,
}: KvRowProps) {
  const valueField =
    valueType === 'textarea' ? (
      <textarea
        value={row.value}
        onChange={(event) => onChange({ ...row, value: event.target.value })}
        placeholder={valuePlaceholder}
        disabled={valueDisabled}
        className={cn(
          'min-h-10 w-full rounded-md border border-input bg-surface-high px-3 py-2 font-mono text-xs text-on-surface outline-none transition placeholder:text-on-surface-muted focus-visible:border-primary/60 focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
          row.locked && 'bg-surface-low text-on-surface-muted',
        )}
      />
    ) : (
      <Input
        value={row.value}
        onChange={(event) => onChange({ ...row, value: event.target.value })}
        placeholder={valuePlaceholder}
        disabled={valueDisabled}
        className={row.locked ? 'bg-surface-low text-on-surface-muted' : undefined}
      />
    );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] gap-2">
      <Input
        value={row.key}
        onChange={(event) => onChange({ ...row, key: event.target.value })}
        placeholder={keyPlaceholder}
        readOnly={row.locked}
        aria-readonly={row.locked}
        className={cn(row.locked && 'cursor-not-allowed bg-surface-low text-on-surface-muted')}
      />
      {valueField}
      <Button
        type="button"
        variant="outline"
        size="icon"
        onClick={onDelete}
        disabled={row.locked}
        title={row.locked ? 'Locked default key' : 'Delete row'}
      >
        {row.locked ? <Lock size={12} /> : <Trash2 size={12} />}
      </Button>
    </div>
  );
}
