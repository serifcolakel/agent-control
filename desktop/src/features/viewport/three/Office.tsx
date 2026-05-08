import { Suspense, useMemo, useState, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { StateItem } from '@/types/api';
import { Desk } from './Desk';
import { Floor } from './Floor';
import { Postprocessing } from './Postprocessing';
import { cn } from '@/lib/utils';

type OfficeProps = {
  liveStates: StateItem[];
  status: 'probing' | 'ready' | 'error';
  connectionState: 'connecting' | 'connected' | 'disconnected';
  agentCount: number;
  errorText: string | null;
};

type DeskPlacement = {
  position: [number, number, number];
  rotationY: number;
  phase: number;
};

const placements: DeskPlacement[] = [
  { position: [-2.55, 0, 1.1], rotationY: 0.32, phase: 0.4 },
  { position: [0, 0, 0.35], rotationY: 0, phase: 1.1 },
  { position: [2.55, 0, 1.1], rotationY: -0.32, phase: 1.7 },
  { position: [-1.35, 0, -1.55], rotationY: 0.22, phase: 2.3 },
  { position: [1.35, 0, -1.55], rotationY: -0.22, phase: 2.8 },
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

function ViewportLegend({ children }: { children: ReactNode }) {
  return <div className="rounded-md border border-border bg-surface-high/80 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">{children}</div>;
}

export function Office({ liveStates, status, connectionState, agentCount, errorText }: OfficeProps) {
  const [postFxEnabled, setPostFxEnabled] = useState(import.meta.env.DEV);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const visibleStates = useMemo(() => {
    const source = liveStates.length > 0 ? liveStates : [createFallbackState(0)];
    const fallbackCount = Math.max(0, placements.length - source.length);
    const padded = [...source, ...Array.from({ length: fallbackCount }, (_, index) => createFallbackState(index + 1))];
    return padded.slice(0, placements.length);
  }, [liveStates]);

  const hoveredState = useMemo(() => visibleStates.find((item) => item.id === hoveredId) ?? null, [hoveredId, visibleStates]);

  return (
    <section className="flex min-h-0 flex-col rounded-lg border border-border bg-surface-low/80 p-4 shadow-[0_14px_45px_hsl(212_50%_2%_/_0.24)]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">3D Viewport</h2>
            <Badge tone="default" className="animate-pulse-cyan">
              React Three Fiber
            </Badge>
          </div>
          <div className="mt-1 text-xs text-on-surface-muted">
            {status === 'ready' ? 'SYS_ACTIVE: TRUE' : 'BOOTING'} · {connectionState} · agents {agentCount}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ViewportLegend>{hoveredState ? `${hoveredState.id} · ${hoveredState.status}` : 'Hover a desk for task details'}</ViewportLegend>
          {import.meta.env.DEV && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPostFxEnabled((value) => !value)}
              className={cn('border-border bg-surface-high font-mono text-[10px] uppercase tracking-[0.18em]')}
            >
              {postFxEnabled ? 'POSTFX ON' : 'POSTFX OFF'}
            </Button>
          )}
        </div>
      </div>

      <div
        className="relative min-h-[360px] overflow-hidden rounded-lg border border-border bg-[#050b12]"
        onPointerLeave={() => setHoveredId(null)}
      >
        <Canvas
          camera={{ position: [0, 2.5, 5], fov: 45 }}
          shadows
          dpr={[1, 1.5]}
          gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
        >
          <color attach="background" args={['#050b12']} />
          <fog attach="fog" args={['#050b12', 7, 18]} />

          <ambientLight intensity={0.85} />
          <directionalLight
            position={[4, 7, 4]}
            intensity={1.75}
            castShadow
            shadow-mapSize-width={1024}
            shadow-mapSize-height={1024}
            shadow-camera-left={-8}
            shadow-camera-right={8}
            shadow-camera-top={8}
            shadow-camera-bottom={-8}
          />
          <pointLight position={[-4, 3.5, -3]} intensity={1.1} color="#5eead4" />
          <pointLight position={[3.5, 2.8, 3]} intensity={0.7} color="#fbbf24" />

          <Suspense fallback={null}>
            <Floor />

            {visibleStates.map((item, index) => {
              const placement = placements[index];
              return (
                <Desk
                  key={item.id}
                  item={item}
                  position={placement.position}
                  rotationY={placement.rotationY}
                  phase={placement.phase}
                  hovered={hoveredId === item.id}
                  onHoverChange={setHoveredId}
                />
              );
            })}

            <OrbitControls
              enablePan={false}
              enableZoom
              minDistance={4.35}
              maxDistance={7.2}
              minPolarAngle={Math.PI / 5}
              maxPolarAngle={Math.PI / 2.08}
              target={[0, 0.86, 0]}
            />

            <Postprocessing enabled={postFxEnabled} />
          </Suspense>
        </Canvas>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-[linear-gradient(180deg,transparent,rgba(3,10,18,0.88)_70%)] px-4 py-3 text-[11px] text-on-surface-soft">
          <div className="max-w-[55%] truncate">
            {hoveredState ? `${hoveredState.role ?? 'agent'} · ${hoveredState.task}` : 'Drag to orbit. Hover a desk to inspect the live state.'}
          </div>
          <div>{postFxEnabled ? 'BLOOM + SCANLINE' : 'POSTFX DISABLED'}</div>
        </div>
      </div>

      {errorText && (
        <pre className="mt-3 whitespace-pre-wrap rounded border border-destructive/30 bg-destructive/10 p-3 font-mono text-[11px] text-destructive">
          {errorText}
        </pre>
      )}
    </section>
  );
}
