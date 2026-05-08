import { Group, Panel, Separator } from 'react-resizable-panels';
import type { StateItem } from '@/types/api';
import { Footer } from '@/features/shell/Footer';
import { Header } from '@/features/shell/Header';
import { useUiStore } from '@/stores/ui.store';

type AppShellProps = {
  status: 'probing' | 'ready' | 'error';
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
  const setLeft = useUiStore((s) => s.internal_setLeftPanelSize);
  const setRight = useUiStore((s) => s.internal_setRightPanelSize);
  const toggleLeft = useUiStore((s) => s.internal_toggleLeft);
  const toggleRight = useUiStore((s) => s.internal_toggleRight);
  const reset = useUiStore((s) => s.internal_resetLayout);
  const openControlPlane = useUiStore((s) => s.internal_openControlPlane);
  const openConfig = useUiStore((s) => s.internal_openConfig);

  return (
    <div className="flex h-full flex-col bg-surface text-on-surface font-sans">
      <Header
        status={props.status}
        agentCount={props.agentCount}
        onControlPlane={openControlPlane}
        onConfig={openConfig}
        onReset={reset}
        onToggleLeft={toggleLeft}
        onToggleRight={toggleRight}
      />

      <Group orientation="horizontal" className="flex-1">
        {leftOpen && (
          <>
            <Panel
              defaultSize={`${leftPanelSize}%`}
              minSize="16%"
              maxSize="40%"
              onResize={(panelSize) => setLeft(panelSize.asPercentage)}
            >
              <aside className="h-full border-r border-border bg-surface-low p-4">
                <h2 className="mb-3 font-mono text-[10px] uppercase tracking-widest text-on-surface-muted">System Monitor</h2>
                <p className="text-sm text-on-surface-soft">settings: {props.settingsCount}</p>
                <p className="text-sm text-on-surface-soft">secrets: {props.secretsCount}</p>
              </aside>
            </Panel>
            <Separator className="w-1 bg-border/40 hover:bg-primary/30" />
          </>
        )}

        <Panel minSize="30%">
          <section className="relative h-full overflow-hidden bg-surface">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_hsl(187_100%_75%_/_0.06),_transparent_55%)]" />
            <div className="relative flex h-full items-center justify-center">
              <div className="space-y-3 text-center">
                <div className="font-mono text-xs uppercase tracking-[0.3em] text-primary">{props.status === 'ready' ? 'SYS_ACTIVE: TRUE' : 'BOOTING'}</div>
                <div className="font-display text-3xl font-semibold text-on-surface">Agent Control Office</div>
                <div className="text-sm text-on-surface-muted">Tauri 2 + React 19 + Tailwind v4 + shadcn</div>
                {props.errorText && <pre className="mx-auto max-w-md whitespace-pre-wrap rounded border border-destructive/30 bg-destructive/10 p-3 text-left font-mono text-[11px] text-destructive">{props.errorText}</pre>}
              </div>
            </div>
          </section>
        </Panel>

        {rightOpen && (
          <>
            <Separator className="w-1 bg-border/40 hover:bg-primary/30" />
            <Panel
              defaultSize={`${rightPanelSize}%`}
              minSize="16%"
              maxSize="40%"
              onResize={(panelSize) => setRight(panelSize.asPercentage)}
            >
              <aside className="h-full border-l border-border bg-surface-low p-4">
                <h2 className="mb-3 font-mono text-[10px] uppercase tracking-widest text-on-surface-muted">Agent State</h2>
                <p className="text-sm text-on-surface-soft">live states: {props.liveStates.length}</p>
                <p className="text-sm text-on-surface-soft">runtime rows: {props.runtimeRows}</p>
              </aside>
            </Panel>
          </>
        )}
      </Group>

      <Footer health={props.status} />
    </div>
  );
}
