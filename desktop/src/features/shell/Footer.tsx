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
  const healthLabel = health === 'ready' ? 'OPTIMAL' : health === 'probing' ? 'PROBING' : 'ERROR';

  return (
    <footer className="app-footer">
      <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
        <div className="footer-stat">
          HEALTH:{' '}
          <span className="footer-val green" id="footer-health" style={{ marginLeft: '6px' }}>
            {healthLabel}
          </span>
        </div>
        <div className="footer-stat">
          ACTIVE:{' '}
          <span className="footer-val cyan" id="footer-active" style={{ marginLeft: '6px' }}>
            {active}
          </span>
        </div>
        <div className="footer-stat">
          WORKING:{' '}
          <span className="footer-val white" id="footer-working" style={{ marginLeft: '6px' }}>
            {working}
          </span>
        </div>
        <div className="footer-stat">
          BLOCKED:{' '}
          <span className="footer-val white" id="footer-blocked" style={{ marginLeft: '6px' }}>
            {blocked}
          </span>
        </div>
        <div className="footer-stat">
          EVENTS:{' '}
          <span className="footer-val cyan" id="footer-events" style={{ marginLeft: '6px' }}>
            {events}
          </span>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
        <div className="footer-stat">
          THREAT:
          <div className="threat-bars" style={{ marginLeft: '6px' }}>
            <div className="t-bar on" />
            <div className="t-bar off" />
            <div className="t-bar off" />
          </div>
          <span className="footer-val green" style={{ marginLeft: '6px' }}>
            MINIMAL
          </span>
        </div>
        <div style={{ width: '1px', height: '12px', background: 'var(--surface-highest)' }} />
        <div className="footer-stat">
          CONTACT:{' '}
          <a
            href="mailto:serifcolakel0@gmail.com"
            className="footer-val white"
            style={{ marginLeft: '6px', textDecoration: 'none' }}
          >
            serifcolakel0@gmail.com
          </a>
        </div>
        <div style={{ width: '1px', height: '12px', background: 'var(--surface-highest)' }} />
        <div className="footer-stat">
          <Clock3 size={11} style={{ marginRight: '4px', verticalAlign: 'middle' }} />
          UTC:{' '}
          <span className="footer-val white" id="footer-utc" style={{ marginLeft: '6px' }}>
            {clock.time}
          </span>
        </div>
      </div>
    </footer>
  );
}
