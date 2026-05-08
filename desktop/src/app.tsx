import { useMemo } from 'react';
import { useAgents } from '@/api/agents.queries';
import { useRuntimeInspector, useSecrets, useSettings } from '@/api/settings.queries';
import { useObservableState } from '@/hooks/use-observable-state';
import { agentStates$ } from '@/streams/sse.stream';

export function App() {
  const agents = useAgents();
  const settings = useSettings();
  const secrets = useSecrets();
  const inspector = useRuntimeInspector();
  const liveStates = useObservableState(agentStates$, []);

  const status: 'probing' | 'ready' | 'error' = useMemo(() => {
    if (agents.isLoading) return 'probing';
    if (agents.error || settings.error || secrets.error || inspector.error) return 'error';
    return 'ready';
  }, [agents.isLoading, agents.error, settings.error, secrets.error, inspector.error]);

  const err =
    (agents.error instanceof Error && agents.error.message) ||
    (settings.error instanceof Error && settings.error.message) ||
    (secrets.error instanceof Error && secrets.error.message) ||
    (inspector.error instanceof Error && inspector.error.message) ||
    null;

  return (
    <div className="flex h-full flex-col bg-surface text-on-surface font-sans">
      <header className="flex h-[var(--header-h)] items-center gap-3 border-b border-border bg-surface-low px-4">
        <span className="font-mono text-xs uppercase tracking-[0.2em] text-primary">AGENT_CTRL</span>
        <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-widest text-on-surface-muted">
          v0.1.0
        </span>
        <div className="ml-auto flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              status === 'ready'
                ? 'bg-success'
                : status === 'error'
                ? 'bg-destructive'
                : 'bg-warning animate-pulse-cyan'
            }`}
          />
          <span className="font-mono text-[10px] uppercase tracking-widest text-on-surface-muted">
            {status === 'ready' && `connected · agents:${agents.data?.items.length ?? 0}`}
            {status === 'probing' && 'probing sidecar...'}
            {status === 'error' && 'disconnected'}
          </span>
        </div>
      </header>

      <main className="grid flex-1 grid-cols-[var(--left-panel-w)_1fr_var(--right-panel-w)] overflow-hidden">
        <aside className="border-r border-border bg-surface-low p-4">
          <h2 className="mb-3 font-mono text-[10px] uppercase tracking-widest text-on-surface-muted">
            System Monitor
          </h2>
          <p className="text-sm text-on-surface-soft">settings: {Object.keys(settings.data?.items ?? {}).length}</p>
          <p className="text-sm text-on-surface-soft">secrets: {Object.keys(secrets.data?.items ?? {}).length}</p>
        </aside>

        <section className="relative overflow-hidden bg-surface">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_hsl(187_100%_75%_/_0.06),_transparent_55%)]" />
          <div className="relative flex h-full items-center justify-center">
            <div className="space-y-3 text-center">
              <div className="font-mono text-xs uppercase tracking-[0.3em] text-primary">
                {status === 'ready' ? 'SYS_ACTIVE: TRUE' : 'BOOTING'}
              </div>
              <div className="font-display text-3xl font-semibold text-on-surface">Agent Control Office</div>
              <div className="text-sm text-on-surface-muted">Tauri 2 + React 19 + Tailwind v4 + shadcn</div>
              {err && (
                <pre className="mx-auto max-w-md whitespace-pre-wrap rounded border border-destructive/30 bg-destructive/10 p-3 text-left font-mono text-[11px] text-destructive">
                  {err}
                </pre>
              )}
            </div>
          </div>
        </section>

        <aside className="border-l border-border bg-surface-low p-4">
          <h2 className="mb-3 font-mono text-[10px] uppercase tracking-widest text-on-surface-muted">
            Agent State
          </h2>
          <p className="text-sm text-on-surface-soft">live states: {liveStates.length}</p>
          <p className="text-sm text-on-surface-soft">runtime rows: {inspector.data?.items.length ?? 0}</p>
        </aside>
      </main>

      <footer className="flex h-[var(--footer-h)] items-center gap-4 border-t border-border bg-surface-low px-4 font-mono text-[10px] uppercase tracking-widest text-on-surface-muted">
        <span>HEALTH: {status}</span>
        <span>ACTIVE: {liveStates.filter((item) => item.active).length}</span>
        <span>WORKING: {liveStates.filter((item) => item.status === 'Working').length}</span>
        <span>BLOCKED: {liveStates.filter((item) => item.status === 'Blocked').length}</span>
        <span>EVENTS: {liveStates.reduce((acc, item) => acc + item.logs.length, 0)}</span>
      </footer>
    </div>
  );
}
