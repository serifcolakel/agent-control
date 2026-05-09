import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { NativeService, NativeServiceAdapter } from '@/types/system';

type NativeServicesProps = {
  adapter: NativeServiceAdapter;
  items: NativeService[];
  isLoading?: boolean;
};

const adapterLabels: Record<NativeServiceAdapter, string> = {
  launchd: 'launchd',
  'windows-service': 'Windows Service',
  'systemd-user': 'systemd-user',
};

function isRunningService(service: NativeService) {
  if (service.pid != null) return true;
  return ['running', 'active', 'loaded'].includes(service.status.toLowerCase());
}

export function NativeServices({ adapter, items, isLoading }: NativeServicesProps) {
  return (
    <section className="rounded-lg border border-border bg-surface-low/80 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">Native Services</h3>
          <p className="font-mono text-[10px] text-on-surface-muted">{adapterLabels[adapter]}</p>
        </div>
        <Badge tone="muted">{items.length}</Badge>
      </div>

      <div className="space-y-1.5">
        {isLoading && <div className="text-xs text-on-surface-muted">monitoring launchctl...</div>}
        {!isLoading && items.length === 0 && (
          <div className="rounded-md border border-border bg-surface-high/70 p-3 text-xs text-on-surface-muted">
            {adapter === 'launchd'
              ? 'No Agent Control launchd services are running.'
              : adapter === 'windows-service'
                ? 'No Windows services are running for Agent Control.'
                : 'No systemd user services are running for Agent Control.'}
          </div>
        )}

        {items.map((service) => {
          const running = isRunningService(service);

          return (
            <article key={service.name} className="flex items-start justify-between gap-2 rounded-md border border-border bg-surface-high/70 p-2">
              <div className="min-w-0">
                <div className="font-mono text-xs uppercase tracking-[0.16em] text-on-surface">{service.name}</div>
                <div className="mt-1 font-mono text-[10px] text-on-surface-muted">
                  {service.pid != null ? `PID ${service.pid}` : `status ${service.status}`}
                </div>
              </div>
              <Badge tone={running ? 'default' : 'outline'} className={cn('shrink-0')}>
                {running ? 'RUNNING' : 'STOPPED'}
              </Badge>
            </article>
          );
        })}
      </div>
    </section>
  );
}
