import { Group, Panel, Separator } from 'react-resizable-panels';
import type { StateItem } from '@/types/api';
import { Footer } from '@/features/shell/Footer';
import { Header } from '@/features/shell/Header';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { useUiStore } from '@/stores/ui.store';

type AppShellProps = {
  status: 'probing' | 'ready' | 'error';
  connectionState: 'connecting' | 'connected' | 'disconnected';
  agentCount: number;
  settingsCount: number;
  secretsCount: number;
  runtimeRows: number;
  liveStates: StateItem[];
  errorText: string | null;
};

export function AppShell(props: AppShellProps) {
  const leftPanelSize = useUiStore((s) => s.leftPanelSize);
  const rightPanelSize = useUiStore((s) => s.rightPanelSize);
  const leftOpen = useUiStore((s) => s.leftOpen);
  const rightOpen = useUiStore((s) => s.rightOpen);
  const controlPlaneOpen = useUiStore((s) => s.controlPlaneOpen);
  const configOpen = useUiStore((s) => s.configOpen);
  const setLeft = useUiStore((s) => s.internal_setLeftPanelSize);
  const setRight = useUiStore((s) => s.internal_setRightPanelSize);
  const toggleLeft = useUiStore((s) => s.internal_toggleLeft);
  const toggleRight = useUiStore((s) => s.internal_toggleRight);
  const reset = useUiStore((s) => s.internal_resetLayout);
  const openControlPlane = useUiStore((s) => s.internal_openControlPlane);
  const closeControlPlane = useUiStore((s) => s.internal_closeControlPlane);
  const openConfig = useUiStore((s) => s.internal_openConfig);
  const closeConfig = useUiStore((s) => s.internal_closeConfig);

  return (
    <div className="grid h-full grid-rows-[var(--header-h)_minmax(0,1fr)_var(--footer-h)] bg-surface font-sans text-on-surface">
      <Header
        connectionState={props.connectionState}
        agentCount={props.agentCount}
        onControlPlane={openControlPlane}
        onConfig={openConfig}
        onReset={reset}
        onToggleLeft={toggleLeft}
        onToggleRight={toggleRight}
      />

      <div className="min-h-0">
        <Group orientation="horizontal" className="h-full min-h-0">
          {leftOpen && (
            <>
              <Panel defaultSize={`${leftPanelSize}%`} minSize="16%" maxSize="40%" onResize={(panelSize) => setLeft(panelSize.asPercentage)}>
                <aside className="h-full border-r border-border bg-surface-low p-4">
                  <h2 className="mb-3 font-mono text-[10px] uppercase tracking-widest text-on-surface-muted">System Monitor</h2>
                  <p className="text-sm text-on-surface-soft">settings: {props.settingsCount}</p>
                  <p className="text-sm text-on-surface-soft">secrets: {props.secretsCount}</p>
                </aside>
              </Panel>
              <Separator className="w-px bg-border/40 transition-colors hover:bg-primary/40" />
            </>
          )}

          <Panel minSize="30%" className="min-w-0">
            <section className="relative h-full overflow-hidden bg-surface">
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_hsl(187_100%_75%_/_0.06),_transparent_55%)]" />
              <div className="absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,_hsl(187_100%_75%_/_0.35),transparent)] animate-scanline" />
              <div className="relative flex h-full items-center justify-center">
                <div className="space-y-3 text-center">
                  <div className="font-mono text-xs uppercase tracking-[0.3em] text-primary">
                    {props.status === 'ready' ? 'SYS_ACTIVE: TRUE' : 'BOOTING'}
                  </div>
                  <div className="font-display text-3xl font-semibold text-on-surface">Agent Control Office</div>
                  <div className="text-sm text-on-surface-muted">Tauri 2 + React 19 + Tailwind v4 + shadcn</div>
                  {props.errorText && (
                    <pre className="mx-auto max-w-md whitespace-pre-wrap rounded border border-destructive/30 bg-destructive/10 p-3 text-left font-mono text-[11px] text-destructive">
                      {props.errorText}
                    </pre>
                  )}
                </div>
              </div>
            </section>
          </Panel>

          {rightOpen && (
            <>
              <Separator className="w-px bg-border/40 transition-colors hover:bg-primary/40" />
              <Panel defaultSize={`${rightPanelSize}%`} minSize="16%" maxSize="40%" onResize={(panelSize) => setRight(panelSize.asPercentage)}>
                <aside className="h-full border-l border-border bg-surface-low p-4">
                  <h2 className="mb-3 font-mono text-[10px] uppercase tracking-widest text-on-surface-muted">Agent State</h2>
                  <p className="text-sm text-on-surface-soft">live states: {props.liveStates.length}</p>
                  <p className="text-sm text-on-surface-soft">runtime rows: {props.runtimeRows}</p>
                </aside>
              </Panel>
            </>
          )}
        </Group>
      </div>

      <Footer health={props.status} />

      <Dialog open={controlPlaneOpen} onOpenChange={(open) => (open ? openControlPlane() : closeControlPlane())}>
        <DialogContent>
          <DialogTitle>Control Plane</DialogTitle>
          <DialogDescription>Bu modal Phase 6 içinde tam kontrol paneline dönüşecek. Şimdilik sadece tetikleme ve persist davranışı doğrulanıyor.</DialogDescription>
          <DialogClose asChild>
            <button type="button" className="ml-auto rounded border border-border bg-surface-high px-3 py-1 text-xs uppercase tracking-[0.18em] text-on-surface-muted">
              Kapat
            </button>
          </DialogClose>
        </DialogContent>
      </Dialog>

      <Dialog open={configOpen} onOpenChange={(open) => (open ? openConfig() : closeConfig())}>
        <DialogContent>
          <DialogTitle>Configuration</DialogTitle>
          <DialogDescription>Runtime settings ve secrets yüzeyleri burada stub olarak açılıyor. Gerçek form katmanları sonraki fazda taşınacak.</DialogDescription>
          <DialogClose asChild>
            <button type="button" className="ml-auto rounded border border-border bg-surface-high px-3 py-1 text-xs uppercase tracking-[0.18em] text-on-surface-muted">
              Kapat
            </button>
          </DialogClose>
        </DialogContent>
      </Dialog>
    </div>
  );
}
