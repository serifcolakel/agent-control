import { RotateCcw, SlidersHorizontal, SquareTerminal, PanelLeftClose, PanelRightClose } from 'lucide-react';
import { InfoTip } from '@/components/InfoTip';

type HeaderProps = {
  status: 'probing' | 'ready' | 'error';
  agentCount: number;
  onControlPlane: () => void;
  onConfig: () => void;
  onReset: () => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
};

function ActionButton({ label, onClick, icon }: { label: string; onClick: () => void; icon: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded border border-border bg-surface-high px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-on-surface-muted hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      {icon}
      {label}
    </button>
  );
}

export function Header(props: HeaderProps) {
  return (
    <header className="flex h-[var(--header-h)] items-center gap-3 border-b border-border bg-surface-low px-4">
      <span className="font-mono text-xs uppercase tracking-[0.2em] text-primary">AGENT_CTRL</span>
      <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-widest text-on-surface-muted">v0.1.0</span>
      <InfoTip content="Bu alan üst kabuktur; gerçek Control Plane modalları Phase 6 içinde taşınacak." />

      <div className="ml-3 hidden items-center gap-2 md:flex">
        <ActionButton label="Control Plane" onClick={props.onControlPlane} icon={<SquareTerminal size={12} />} />
        <ActionButton label="Configure" onClick={props.onConfig} icon={<SlidersHorizontal size={12} />} />
        <ActionButton label="Reset" onClick={props.onReset} icon={<RotateCcw size={12} />} />
        <ActionButton label="Toggle Left" onClick={props.onToggleLeft} icon={<PanelLeftClose size={12} />} />
        <ActionButton label="Toggle Right" onClick={props.onToggleRight} icon={<PanelRightClose size={12} />} />
      </div>

      <div className="ml-auto flex items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${props.status === 'ready' ? 'bg-success' : props.status === 'error' ? 'bg-destructive' : 'bg-warning animate-pulse-cyan'}`} />
        <span className="font-mono text-[10px] uppercase tracking-widest text-on-surface-muted">
          {props.status === 'ready' && `connected · agents:${props.agentCount}`}
          {props.status === 'probing' && 'probing sidecar...'}
          {props.status === 'error' && 'disconnected'}
        </span>
      </div>
    </header>
  );
}
