import { Channel, invoke } from '@tauri-apps/api/core';
import { defer, Observable, scan, shareReplay, timer } from 'rxjs';
import { retry } from 'rxjs/operators';
import { z } from 'zod';
import { stateItemSchema, type StateItem } from '@/types/api';

export type AgentStatesConnection = 'connecting' | 'connected' | 'disconnected';

export type AgentStreamMessage =
  | {
      kind: 'status';
      connection: AgentStatesConnection;
      error?: string;
    }
  | {
      kind: 'snapshot';
      items: StateItem[];
    };

export type AgentStatesSnapshot = {
  connection: AgentStatesConnection;
  items: StateItem[];
  errorText: string | null;
};

export type AgentStateTransitionSound = 'taskStart' | 'taskDone' | 'statusChange';

const backoffMs = [500, 1_000, 2_000, 4_000, 8_000];

const agentStreamMessageSchema = z.union([
  z.object({
    kind: z.literal('status'),
    connection: z.enum(['connecting', 'connected', 'disconnected']),
    error: z.string().optional(),
  }),
  z.object({
    kind: z.literal('snapshot'),
    items: stateItemSchema.array(),
  }),
]);

const initialSnapshot: AgentStatesSnapshot = {
  connection: 'connecting',
  items: [],
  errorText: null,
};

export function reduceAgentStatesSnapshot(
  snapshot: AgentStatesSnapshot,
  message: AgentStreamMessage,
): AgentStatesSnapshot {
  if (message.kind === 'snapshot') {
    return {
      connection: 'connected',
      items: message.items,
      errorText: null,
    };
  }

  return {
    connection: message.connection,
    items: snapshot.items,
    errorText: message.error ?? (message.connection === 'connected' ? null : snapshot.errorText),
  };
}

export function deriveAgentStateTransitions(
  previousItems: StateItem[],
  nextItems: StateItem[],
): AgentStateTransitionSound[] {
  const previousById = new Map(previousItems.map((item) => [item.id, item] as const));

  return nextItems.flatMap((item) => {
    const previous = previousById.get(item.id);
    if (!previous) {
      return [];
    }

    if (!previous.active && item.active) {
      return ['taskStart' as const];
    }

    if (previous.active && !item.active) {
      return ['taskDone' as const];
    }

    if (previous.task_id !== item.task_id && item.task_id) {
      return ['statusChange' as const];
    }

    return [];
  });
}

function createAgentStreamObservable() {
  return defer(
    () =>
      new Observable<AgentStreamMessage>((subscriber) => {
        let closed = false;
        const channel = new Channel((rawMessage: unknown) => {
          try {
            const parsed = agentStreamMessageSchema.parse(rawMessage) as AgentStreamMessage;
            subscriber.next(parsed);
          } catch (error) {
            subscriber.error(error);
          }
        });

        void invoke('stream_agent_states', { channel }).catch((error: unknown) => {
          if (!closed) {
            subscriber.error(error);
          }
        });

        return () => {
          closed = true;
          channel.onmessage = () => void 0;
        };
      }),
  );
}

export const agentStates$ = createAgentStreamObservable().pipe(
  scan(reduceAgentStatesSnapshot, initialSnapshot),
  retry({
    delay: (_error, retryCount) => timer(backoffMs[Math.min(retryCount - 1, backoffMs.length - 1)]),
  }),
  // Keep the latest snapshot hot for dialog consumers.
  shareReplay({ bufferSize: 1, refCount: true }),
);

export function createInitialAgentStatesSnapshot(): AgentStatesSnapshot {
  return initialSnapshot;
}
