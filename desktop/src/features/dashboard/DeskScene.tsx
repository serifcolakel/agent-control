import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { useAgentsStore, selectAgentItems } from '@/stores/agents.store';
import type { StateItem } from '@/types/api';
import { cn } from '@/lib/utils';
import { Desk3D } from '@/features/dashboard/Desk3D';

type DeskSceneProps = {
  onOpenDossier: (agentId: string) => void;
  className?: string;
};

type Placement = {
  lean: number;
  phase: number;
};

const placements: Placement[] = [
  { lean: 18, phase: 0 },
  { lean: 4, phase: 1.7 },
  { lean: -18, phase: 3.4 },
  { lean: 12, phase: 5.1 },
  { lean: -12, phase: 6.8 },
];

function createFallbackState(index: number): StateItem {
  return {
    id: `standby-${index + 1}`,
    status: index === 0 ? 'Ready' : 'Idle',
    room: index === 0 ? 'Control' : 'Lobby',
    task: index === 0 ? 'Waiting for live agent state' : 'Idle viewport slot',
    history: [],
    logs: [],
    active: index === 0,
    task_id: null,
  };
}

export function DeskScene({ onOpenDossier, className }: DeskSceneProps) {
  const liveStates = useAgentsStore(selectAgentItems);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const visibleStates = useMemo(() => {
    const source = liveStates.length > 0 ? liveStates : [createFallbackState(0)];
    const fallbackCount = Math.max(0, placements.length - source.length);
    const padded = [...source, ...Array.from({ length: fallbackCount }, (_, index) => createFallbackState(index + 1))];
    return padded.slice(0, placements.length);
  }, [liveStates]);

  const hoveredState = useMemo(() => visibleStates.find((item) => item.id === hoveredId) ?? null, [hoveredId, visibleStates]);

  return (
    <section
      className={cn(
        'flex min-h-0 flex-col rounded-lg border border-border bg-surface-low/80 p-4 shadow-[0_14px_45px_hsl(212_50%_2%_/_0.24)]',
        className,
      )}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">3D Desk Scene</h2>
            <Badge tone="default" className="animate-pulse-cyan">
              SYS_ACTIVE: TRUE
            </Badge>
          </div>
          <div className="mt-1 text-xs text-on-surface-muted">CSS 3D desk cluster · hover a desk to inspect the live state.</div>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="outline">DESKS {visibleStates.length}</Badge>
          <Badge tone="muted">{hoveredState ? hoveredState.status : 'Ready'}</Badge>
        </div>
      </div>

      <div
        className="scene-area relative min-h-[420px] flex-1 overflow-hidden rounded-lg border border-border bg-[#050b12]"
        onPointerLeave={() => setHoveredId(null)}
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_hsl(187_100%_75%_/_0.12),_transparent_55%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,11,18,0.78)_0%,rgba(5,11,18,0.96)_100%)]" />
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'linear-gradient(rgba(72,241,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(72,241,255,0.06) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
            maskImage: 'linear-gradient(to bottom, black 25%, transparent 92%)',
          }}
        />
        <div className="absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,_hsl(187_100%_75%_/_0.35),transparent)] animate-scanline" />

        <div className="absolute left-4 top-4 rounded-md border border-border bg-surface-high/80 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
          Hover for task details
        </div>

        <div className="desk-container absolute bottom-[18%] left-1/2 flex items-end gap-12 [perspective:900px] -translate-x-1/2">
          {visibleStates.map((item, index) => {
            const placement = placements[index];
            return (
              <Desk3D
                key={item.id}
                item={item}
                index={index}
                lean={placement.lean}
                phase={placement.phase}
                hovered={hoveredId === item.id}
                onHoverChange={setHoveredId}
                onOpenDossier={onOpenDossier}
              />
            );
          })}
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-[linear-gradient(180deg,transparent,rgba(3,10,18,0.88)_70%)] px-4 py-3 text-[11px] text-on-surface-soft">
          <div className="max-w-[55%] truncate">
            {hoveredState ? `${hoveredState.role ?? 'agent'} · ${hoveredState.task}` : 'Drag-free scene. Hover a desk to inspect the live state.'}
          </div>
          <div>{hoveredState ? `${hoveredState.room} · ${hoveredState.status}` : 'BLOOM + SCANLINE'}</div>
        </div>
      </div>
    </section>
  );
}
