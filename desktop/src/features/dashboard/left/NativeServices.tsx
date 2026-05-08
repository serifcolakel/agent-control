import { useNativeServices } from '@/api/system.queries';
import { Badge } from '@/components/ui/badge';

const adapterLabels = {
  launchd: 'launchd',
  'windows-service': 'Windows Service',
  'systemd-user': 'systemd-user',
} as const;

export function NativeServices() {
  const nativeServices = useNativeServices();
  const items = nativeServices.data?.items ?? [];
  const adapter = nativeServices.data?.adapter ?? 'launchd';
  const adapterLabel = adapterLabels[adapter as keyof typeof adapterLabels];

  return (
    <section className="rounded-lg border border-border bg-surface-low/80 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">Background Services</h2>
          <p className="font-mono text-[10px] text-on-surface-muted">{adapterLabel}</p>
        </div>
        <Badge tone="muted">{items.length}</Badge>
      </div>

      {nativeServices.isLoading && <div className="text-xs text-on-surface-muted">loading background services...</div>}
      {!nativeServices.isLoading && items.length === 0 && (
        <div className="rounded-md border border-border bg-surface-high/70 p-3 text-xs text-on-surface-muted">
          {adapter === 'launchd'
            ? 'No Agent Control launchd services are running.'
            : adapter === 'windows-service'
              ? 'No Windows services are running for Agent Control.'
              : 'No systemd user services are running for Agent Control.'}
        </div>
      )}

      <div className="space-y-2">
        {items.map((item) => (
          <article key={item.name} className="flex items-start justify-between gap-3 rounded-md border border-border bg-surface-high/70 p-3">
            <div>
              <div className="font-mono text-xs uppercase tracking-[0.16em] text-on-surface">{item.name}</div>
              <div className="mt-1 font-mono text-[10px] text-on-surface-muted">{item.pid ? `pid ${item.pid}` : 'stopped'}</div>
            </div>
            <Badge tone={item.pid ? 'default' : 'outline'}>{item.status}</Badge>
          </article>
        ))}
      </div>
    </section>
  );
}
