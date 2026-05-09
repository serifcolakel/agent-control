import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { KvRow } from '@/features/forms/KvRow';
import type { KvEntry } from '@/features/forms/KvRow';

type KvListProps = {
  rows: KvEntry[];
  onChange: (rows: KvEntry[]) => void;
  addLabel: string;
  emptyLabel: string;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  valueType?: 'input' | 'textarea';
  valueDisabled?: boolean;
  className?: string;
};

function makeRowId() {
  return globalThis.crypto?.randomUUID?.() ?? `kv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function KvList({
  rows,
  onChange,
  addLabel,
  emptyLabel,
  keyPlaceholder,
  valuePlaceholder,
  valueType,
  valueDisabled,
  className,
}: KvListProps) {
  const updateRow = (index: number, nextRow: KvEntry) => {
    onChange(rows.map((row, rowIndex) => (rowIndex === index ? nextRow : row)));
  };

  const deleteRow = (index: number) => {
    onChange(rows.filter((_, rowIndex) => rowIndex !== index));
  };

  const addRow = () => {
    onChange([
      ...rows,
      {
        id: makeRowId(),
        key: '',
        value: '',
      },
    ]);
  };

  return (
    <div className={className}>
      <div className="space-y-2">
        {rows.map((row, index) => (
          <KvRow
            key={row.id}
            row={row}
            onChange={(nextRow) => updateRow(index, nextRow)}
            onDelete={() => deleteRow(index)}
            keyPlaceholder={keyPlaceholder}
            valuePlaceholder={valuePlaceholder}
            valueType={valueType}
            valueDisabled={valueDisabled}
          />
        ))}
        {!rows.length && <div className="text-xs text-on-surface-muted">{emptyLabel}</div>}
      </div>
      <div className="mt-3">
        <Button type="button" variant="outline" size="sm" onClick={addRow}>
          <Plus size={12} />
          {addLabel}
        </Button>
      </div>
    </div>
  );
}
