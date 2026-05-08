import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

export function App() {
  const [port, setPort] = useState<number | null>(null);
  const [status, setStatus] = useState<'idle' | 'probing' | 'ready' | 'error'>('idle');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus('probing');
    invoke<number>('get_sidecar_port')
      .then(async (p) => {
        if (cancelled) return;
        setPort(p);
        const r = await fetch(`http://127.0.0.1:${p}/api/agents`).catch(() => null);
        if (!r || !r.ok) {
          setStatus('error');
          setErr('sidecar /api/agents not reachable');
          return;
        }
        setStatus('ready');
      })
      .catch((e) => {
        if (cancelled) return;
        setStatus('error');
        setErr(String(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="flex h-full flex-col bg-surface text-on-surface font-sans">
      <header className="flex h-[var(--header-h)] items-center gap-3 border-b border-border bg-surface-low px-4">
        <span className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
          AGENT_CTRL
        </span>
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
            {status === 'ready' && `connected · :${port}`}
            {status === 'probing' && 'probing sidecar...'}
            {status === 'error' && 'disconnected'}
            {status === 'idle' && 'idle'}
          </span>
        </div>
      </header>

      <main className="grid flex-1 grid-cols-[var(--left-panel-w)_1fr_var(--right-panel-w)] overflow-hidden">
        <aside className="border-r border-border bg-surface-low p-4">
          <h2 className="mb-3 font-mono text-[10px] uppercase tracking-widest text-on-surface-muted">
            System Monitor
          </h2>
          <p className="text-sm text-on-surface-soft">Phase 4 placeholder.</p>
        </aside>

        <section className="relative overflow-hidden bg-surface">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_hsl(187_100%_75%_/_0.06),_transparent_55%)]" />
          <div className="relative flex h-full items-center justify-center">
            <div className="space-y-3 text-center">
              <div className="font-mono text-xs uppercase tracking-[0.3em] text-primary">
                {status === 'ready' ? 'SYS_ACTIVE: TRUE' : 'BOOTING'}
              </div>
              <div className="font-display text-3xl font-semibold text-on-surface">
                Agent Control Office
              </div>
              <div className="text-sm text-on-surface-muted">
                Tauri 2 + React 19 + Tailwind v4 + shadcn
              </div>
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
          <p className="text-sm text-on-surface-soft">Phase 4 placeholder.</p>
        </aside>
      </main>

      <footer className="flex h-[var(--footer-h)] items-center gap-4 border-t border-border bg-surface-low px-4 font-mono text-[10px] uppercase tracking-widest text-on-surface-muted">
        <span>HEALTH: —</span>
        <span>ACTIVE: —</span>
        <span>WORKING: —</span>
        <span>BLOCKED: —</span>
        <span>EVENTS: —</span>
      </footer>
    </div>
  );
}
