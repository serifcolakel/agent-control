import { useNativeServices } from '@/api/system.queries';
import { Badge } from '@/components/ui/badge';

export function NativeServices() {
  const nativeServices = useNativeServices();
  const items = nativeServices.data?.items ?? [];

  return (
    <section className="rounded-lg border border-border bg-surface-low/80 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">Native Services</h2>
        <Badge tone="muted">{items.length}</Badge>
      </div>

      {nativeServices.isLoading && <div className="text-xs text-on-surface-muted">loading launchd...</div>}
      {!nativeServices.isLoading && items.length === 0 && (
        <div className="rounded-md border border-border bg-surface-high/70 p-3 text-xs text-on-surface-muted">
          {navigator.platform.toLowerCase().includes('mac') ? 'No Agent Control launchd services are running.' : 'launchd is unavailable on this platform.'}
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
