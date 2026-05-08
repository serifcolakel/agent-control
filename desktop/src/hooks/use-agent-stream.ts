import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { agentStates$, type AgentStatesSnapshot } from '@/streams/agent-sse';
import { qk } from '@/api/keys';
import { useAgentsStore } from '@/stores/agents.store';

type AgentStreamViewState = AgentStatesSnapshot & {
  status: 'probing' | 'ready' | 'error';
};

const initialViewState: AgentStreamViewState = {
  connection: 'connecting',
  items: [],
  errorText: null,
  status: 'probing',
};

export function useAgentStream(): AgentStreamViewState {
  const queryClient = useQueryClient();
  const internalSetItems = useAgentsStore((state) => state.internal_setItems);
  const [state, setState] = useState<AgentStreamViewState>(initialViewState);

  useEffect(() => {
    let mounted = true;

    const subscription = agentStates$.subscribe({
      next: (snapshot) => {
        if (!mounted) return;

        internalSetItems(snapshot.items);
        void queryClient.invalidateQueries({ queryKey: qk.agents() });
        setState({
          ...snapshot,
          status:
            snapshot.errorText !== null
              ? 'error'
              : snapshot.connection === 'connected' || snapshot.items.length > 0
                ? 'ready'
                : 'probing',
        });
      },
      error: (error: unknown) => {
        if (!mounted) return;
        const errorText = error instanceof Error ? error.message : String(error);
        setState((current) => ({
          ...current,
          connection: 'disconnected',
          errorText,
          status: 'error',
        }));
      },
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [internalSetItems, queryClient]);

  return state;
}
