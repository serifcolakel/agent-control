import { useEffect, useMemo } from 'react';
import { useAgents } from '@/api/agents.queries';
import { AppShell } from '@/features/shell/AppShell';
import { useObservableState } from '@/hooks/use-observable-state';
import { agentStates$, type AgentStatesSnapshot } from '@/streams/sse.stream';
import { useAgentsStore } from '@/stores/agents.store';

export function App() {
  const agents = useAgents();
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
    if (agents.error) return 'error';
    return 'ready';
  }, [agents.isLoading, agents.error]);

  const err = (agents.error instanceof Error && agents.error.message) || null;

  return (
    <AppShell
      status={status}
      connectionState={agentStream.connection}
      agentCount={agents.data?.items.length ?? 0}
      liveStates={liveStates}
      errorText={err}
    />
  );
}
