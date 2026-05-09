import { Activity, Cpu, MemoryStick } from 'lucide-react';
import { useSystemInfo } from '@/api/system.queries';
import { Badge } from '@/components/ui/badge';
import { InfoTip } from '@/components/InfoTip';
import { MonitorBar } from '@/features/dashboard/MonitorBar';
import { NativeServices } from '@/features/dashboard/NativeServices';
import { ProcessList } from '@/features/dashboard/ProcessList';

export function SystemMonitor() {
  const systemInfo = useSystemInfo();
  const info = systemInfo.data;

  return (
    <section className="rounded-lg border border-border bg-surface-low/80 p-4 shadow-[0_12px_40px_hsl(212_50%_2%_/_0.22)]">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">System Monitor</h2>
            <InfoTip content="CPU, RAM, process ve native service snapshot'ı 5 saniyede bir yenilenir." />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Badge tone="default" className="animate-pulse-cyan">
              <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-primary" />
              SYSTEM ACTIVE
            </Badge>
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-high px-2 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-soft">
              <Activity size={11} />
              5s POLL
            </span>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-high px-2 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
          <Activity size={11} />
          Live
        </span>
      </div>

      <div className="space-y-3">
        <MonitorBar
          icon={<Cpu size={13} />}
          label="CPU"
          detail={systemInfo.isError ? 'error' : 'live snapshot'}
          percent={info?.cpu_pct ?? 0}
          barClassName="bg-primary shadow-[0_0_10px_hsl(var(--primary)_/_0.5)]"
        />
        <MonitorBar
          icon={<MemoryStick size={13} />}
          label="RAM"
          detail={systemInfo.isError ? 'error' : 'live snapshot'}
          percent={info?.ram_pct ?? 0}
          barClassName="bg-[rgba(129,236,255,0.8)] shadow-[0_0_10px_rgba(129,236,255,0.35)]"
        />
      </div>

      <div className="mt-4 space-y-3">
        <ProcessList
          processes={info?.processes ?? []}
          opencodeActive={info?.opencode_active ?? false}
          isLoading={systemInfo.isLoading}
        />
        <NativeServices
          adapter={info?.native_service_adapter ?? 'launchd'}
          items={info?.native_services ?? []}
          isLoading={systemInfo.isLoading}
        />
      </div>
    </section>
  );
}
