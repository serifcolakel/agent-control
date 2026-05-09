import type { RuntimeEvent } from '@/types/api';
import { cn } from '@/lib/utils';

type InspectorEventsProps = {
  events: RuntimeEvent[];
  compact?: boolean;
};

function formatEventTime(createdAt?: string) {
  if (!createdAt) return '--:--:--';
  const timeMatch = createdAt.match(/T(\d{2}:\d{2}:\d{2})/);
  return timeMatch?.[1] ?? createdAt.slice(0, 19);
}

export function InspectorEvents({ events, compact = false }: InspectorEventsProps) {
  return (
    <div
      className={cn(
        'rounded-md border border-border bg-surface-low/80 p-2',
        compact ? 'max-h-36' : 'max-h-40',
        'overflow-auto',
      )}
    >
      {events.length ? (
        <div className="flex flex-col gap-1">
          {events.map((event, index) => (
            <div
              key={`${event.created_at ?? 'event'}-${event.event_type ?? 'unknown'}-${index}`}
              className="rounded border border-border/60 bg-surface-high/40 px-2 py-1 text-[10px] leading-5 text-on-surface-soft"
            >
              <span className="font-mono text-primary">
                [{formatEventTime(event.created_at)}]
              </span>{' '}
              {event.event_type ?? 'event'} · {event.task_identifier ?? '-'}{' '}
              {event.task_title ?? ''}
            </div>
          ))}
        </div>
      ) : (
        <div className="px-1 py-0.5 font-mono text-[10px] text-on-surface-muted">
          No events
        </div>
      )}
    </div>
  );
}
