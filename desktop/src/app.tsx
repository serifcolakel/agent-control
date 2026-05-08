import { AppShell } from '@/features/shell/AppShell';
import { useAgentsStore } from '@/stores/agents.store';
import { useAgentStream } from '@/hooks/use-agent-stream';

export function App() {
  const stream = useAgentStream();
  const liveStates = useAgentsStore((state) => state.items);

  return (
    <AppShell
      status={stream.status}
      connectionState={stream.connection}
      agentCount={liveStates.length}
      liveStates={liveStates}
      errorText={stream.errorText}
    />
  );
}
