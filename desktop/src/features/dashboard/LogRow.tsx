import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { LogRow as LogRowType } from '@/streams/log-filter.pipeline';
import { shortAgentId } from '@/streams/log-filter.pipeline';

type LogRowProps = {
  row: LogRowType;
};

const rowToneClass: Record<LogRowType['tagClass'], string> = {
  pre: 'bg-warning/10 text-warning border-warning/20',
  post: 'bg-success/10 text-success border-success/20',
  agent: 'bg-primary/10 text-primary border-primary/20',
};

export function LogRow({ row }: LogRowProps) {
  return (
    <article className="flex items-start gap-3 rounded-md border border-border bg-surface-high/70 px-3 py-2 font-mono text-[11px] leading-relaxed text-on-surface-soft">
      <span className="w-[60px] shrink-0 text-on-surface-muted">{row.timestamp}</span>
      <Badge tone="outline" className={cn('shrink-0', rowToneClass[row.tagClass])}>
        {row.tagText}
      </Badge>
      <span className="shrink-0 text-primary">@{shortAgentId(row.agentId)}</span>
      <span className="min-w-0 flex-1 break-words">{row.message}</span>
    </article>
  );
}
