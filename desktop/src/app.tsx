import { useEffect, useMemo } from 'react';
import { useAgents } from '@/api/agents.queries';
import { useRuntimeInspector, useSecrets, useSettings } from '@/api/settings.queries';
import { AppShell } from '@/features/shell/AppShell';
import { useObservableState } from '@/hooks/use-observable-state';
import { agentStates$, type AgentStatesSnapshot } from '@/streams/sse.stream';
import { useAgentsStore } from '@/stores/agents.store';

export function App() {
  const agents = useAgents();
  const settings = useSettings();
  const secrets = useSecrets();
  const inspector = useRuntimeInspector();
  const agentStream = useObservableState<AgentStatesSnapshot>(agentStates$, {
    connection: 'connecting',
    items: [],
  });
  const liveStates = agentStream.items;
  const setStoreItems = useAgentsStore((s) => s.internal_setItems);

  useEffect(() => {
    setStoreItems(liveStates);
  }, [liveStates, setStoreItems]);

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
    <AppShell
      status={status}
      connectionState={agentStream.connection}
      agentCount={agents.data?.items.length ?? 0}
      settingsCount={Object.keys(settings.data?.items ?? {}).length}
      secretsCount={Object.keys(secrets.data?.items ?? {}).length}
      runtimeRows={inspector.data?.items.length ?? 0}
      liveStates={liveStates}
      errorText={err}
    />
  );
}
