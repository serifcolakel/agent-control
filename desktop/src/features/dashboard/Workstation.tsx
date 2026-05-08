import { useMemo } from 'react';
import type { StateItem } from '@/types/api';
import { cn } from '@/lib/utils';
import { AgentAvatar } from '@/features/dashboard/AgentAvatar';
import { getAgentStateTheme } from '@/features/viewport/three/state-theme';

type WorkstationProps = {
  item: StateItem;
  lean: number;
  hovered: boolean;
  className?: string;
};

function screenLines(item: StateItem) {
  if (item.active) {
    return [`▶ ${item.id}`, '▸ WORKING', item.task_id || 'SYS_OK'];
  }

  return [`■ ${item.id}`, 'STANDBY', '-------'];
}

export function Workstation({ item, lean, hovered, className }: WorkstationProps) {
  const theme = useMemo(() => getAgentStateTheme(item), [item]);
  const lines = screenLines(item);
  const workstationTransform = `rotateX(${hovered ? 4 : 8}deg) rotateY(${lean}deg)`;

  return (
    <div
      className={cn('workstation w-[140px] transition-[transform,filter] duration-300 [transform-style:preserve-3d]', className)}
      style={{ transform: workstationTransform, transformStyle: 'preserve-3d' }}
    >
      <div className="ws-monitor-wrap relative mb-[-2px] flex justify-center">
        <div
          className="relative flex h-[60px] w-[90px] items-center justify-center overflow-hidden border-2 bg-[#020a10]"
          style={{
            borderColor: theme.accentColor,
            boxShadow: item.active ? `0 0 16px ${theme.accentColor}22` : 'none',
          }}
        >
          <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(0deg,rgba(0,0,0,0.15)_0px,rgba(0,0,0,0.15)_1px,transparent_1px,transparent_3px)]" />
          <div className="relative z-10 px-2 text-center font-mono text-[8px] leading-4 tracking-[0.05em]">
            <div style={{ color: theme.accentColor }}>{lines[0]}</div>
            <div className="text-on-surface">{lines[1]}</div>
            <div className="text-on-surface-soft">{lines[2]}</div>
          </div>
        </div>
      </div>

      <div className="mx-auto h-[18px] w-[4px]" style={{ background: `${theme.accentColor}26` }} />
      <div className="mx-auto h-[4px] w-[28px]" style={{ background: `${theme.accentColor}1f` }} />

      <div className="mt-[-2px] flex items-end justify-between rounded border border-border bg-[#18293a] px-2 pb-1 pt-0 shadow-[0_4px_0_#060e17,0_5px_0_#04090f]" style={{ borderColor: `${theme.accentColor}26` }}>
        <div className="h-2 w-[50px] border border-border/60 bg-[rgba(129,236,255,0.07)]" />
        <div className="h-[13px] w-[10px] border border-[rgba(255,215,9,0.25)] bg-[rgba(255,215,9,0.12)] shadow-[0_0_6px_rgba(255,215,9,0.15)]" />
      </div>

      <div className="mt-[-1px] h-[12px] w-full rounded-b border border-t-0 bg-[#070e18]" style={{ borderColor: `${theme.accentColor}12` }} />

      <div className="ws-agent-avatar mt-2 text-center">
        <div
          className={cn(
            'mx-auto inline-flex rounded-md bg-[rgba(0,0,0,0.25)] p-1',
            item.active && 'shadow-[0_0_22px_rgba(94,234,212,0.34),0_0_6px_rgba(94,234,212,0.55),inset_0_0_12px_rgba(0,0,0,0.4)]',
          )}
        >
          <AgentAvatar item={item} size={64} />
        </div>
        <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em]" style={{ color: item.active ? theme.accentColor : 'var(--on-surface-muted)' }}>
          {item.id}
        </div>
      </div>
    </div>
  );
}
