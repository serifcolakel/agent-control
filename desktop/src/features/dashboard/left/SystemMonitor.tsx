import type { ReactNode } from 'react';
import { Activity, BatteryCharging, Cpu, MemoryStick } from 'lucide-react';
import { InfoTip } from '@/components/InfoTip';
import { useSystemBattery, useSystemCpu, useSystemInfo, useSystemMem } from '@/api/system.queries';
import { cn } from '@/lib/utils';
import { ProcessList } from '@/features/dashboard/ProcessList';
import { NativeServices } from '@/features/dashboard/NativeServices';

function clampPercent(value: number) {
  return Math.max(0, Math.min(100, value));
}

function MetricBar({
  icon,
  label,
  detail,
  percent,
  active,
}: {
  icon: ReactNode;
  label: string;
  detail: string;
  percent: number;
  active: boolean;
}) {
  return (
    <div className="space-y-2 rounded-md border border-border bg-surface-high/70 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface-low text-primary">
            {icon}
          </span>
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">{label}</div>
            <div className="text-[11px] text-on-surface-soft">{detail}</div>
          </div>
        </div>
        <span className={cn('font-mono text-[10px] uppercase tracking-[0.18em]', active ? 'text-primary' : 'text-on-surface-muted')}>
          {percent.toFixed(0)}%
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface">
        <div
          className={cn('h-full rounded-full transition-[width] duration-300', active ? 'bg-primary' : 'bg-on-surface-muted/40')}
          style={{ width: `${clampPercent(percent)}%` }}
        />
      </div>
    </div>
  );
}

export function SystemMonitor() {
  const cpu = useSystemCpu();
  const mem = useSystemMem();
  const battery = useSystemBattery();
  const systemInfo = useSystemInfo();
  const info = systemInfo.data;

  return (
    <section className="rounded-lg border border-border bg-surface-low/80 p-3 shadow-[0_12px_40px_hsl(212_50%_2%_/_0.22)]">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">System Monitor</h2>
            <InfoTip content="CPU, RAM ve pil verileri Tauri invoke komutları ile 2 saniyede bir yenilenir." />
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-high px-2 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
            <Activity size={11} />
            Live
          </span>
        </div>
      </div>

      <div className="space-y-2">
        <MetricBar
          icon={<Cpu size={13} />}
          label={cpu.data?.label ?? 'CPU'}
          detail={cpu.data?.detail ?? (cpu.isError ? 'error' : 'polling')}
          percent={cpu.data?.percent ?? 0}
          active={cpu.data?.available ?? false}
        />
        <MetricBar
          icon={<MemoryStick size={13} />}
          label={mem.data?.label ?? 'RAM'}
          detail={mem.data?.detail ?? (mem.isError ? 'error' : 'polling')}
          percent={mem.data?.percent ?? 0}
          active={mem.data?.available ?? false}
        />
        <MetricBar
          icon={<BatteryCharging size={13} />}
          label={battery.data?.label ?? 'Battery'}
          detail={battery.data?.detail ?? (battery.isError ? 'error' : 'unavailable')}
          percent={battery.data?.percent ?? 0}
          active={battery.data?.available ?? false}
        />
      </div>

      <div className="mt-2 space-y-2">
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
