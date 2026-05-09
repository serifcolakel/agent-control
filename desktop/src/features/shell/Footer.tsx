import { Clock3 } from 'lucide-react';
import { useAgentsStore, selectActiveCount, selectBlockedCount, selectEventsCount, selectWorkingCount } from '@/stores/agents.store';
import { useUtcClock } from '@/features/dashboard/ClockWidget';

type FooterProps = {
  health: 'probing' | 'ready' | 'error';
};

export function Footer({ health }: FooterProps) {
  const active = useAgentsStore(selectActiveCount);
  const working = useAgentsStore(selectWorkingCount);
  const blocked = useAgentsStore(selectBlockedCount);
  const events = useAgentsStore(selectEventsCount);
  const clock = useUtcClock();

  return (
    <footer className="flex h-[var(--footer-h)] items-center gap-4 border-t border-border bg-surface-low px-4 font-mono text-[10px] uppercase tracking-widest text-on-surface-muted">
      <span>HEALTH: {health}</span>
      <span>ACTIVE: {active}</span>
      <span>WORKING: {working}</span>
      <span>BLOCKED: {blocked}</span>
      <span>EVENTS: {events}</span>
      <span className="ml-auto inline-flex items-center gap-1.5 border-l border-border/60 pl-4 text-on-surface-soft">
        <Clock3 size={11} />
        UTC: {clock.time}
      </span>
    </footer>
  );
}
