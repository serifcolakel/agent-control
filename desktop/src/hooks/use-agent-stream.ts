import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  agentStates$,
  deriveAgentStateTransitions,
  type AgentStatesSnapshot,
} from '@/streams/agent-sse';
import { qk } from '@/api/keys';
import { useAgentsStore } from '@/stores/agents.store';
import { sfx } from '@/lib/sfx';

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
  const previousItemsRef = useRef<AgentStatesSnapshot['items']>([]);
  const [state, setState] = useState<AgentStreamViewState>(initialViewState);

  useEffect(() => {
    let mounted = true;

    const unlockAudio = () => {
      void sfx.prime();
    };

    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });

    const subscription = agentStates$.subscribe({
      next: (snapshot) => {
        if (!mounted) return;

        const transitions = deriveAgentStateTransitions(previousItemsRef.current, snapshot.items);
        previousItemsRef.current = snapshot.items;
        for (const transition of transitions) {
          sfx[transition]();
        }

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
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, [internalSetItems, queryClient]);

  return state;
}
