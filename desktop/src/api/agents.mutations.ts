import { useMutation, useQueryClient } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { apiPost } from '@/api/client';
import { qk } from '@/api/keys';
import { actionResponseSchema, agentsResponseSchema, deleteAgentResponseSchema, upsertAgentResponseSchema, type Agent, type AgentsResponse } from '@/types/api';

export function useUpsertAgent() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (payload: { agent: Agent; originalId?: string }) => {
      const agent = payload.originalId ? { ...payload.agent, id: payload.originalId } : payload.agent;
      return upsertAgentResponseSchema.parse(
        await invoke('upsert_agent', {
          agent,
          original_id: payload.originalId,
        }),
      );
    },
    onMutate: async (payload) => {
      await qc.cancelQueries({ queryKey: qk.agents() });
      const previous = qc.getQueryData<AgentsResponse>(qk.agents());
      if (previous) {
        const nextAgent = payload.originalId ? { ...payload.agent, id: payload.originalId } : payload.agent;
        const nextItems = payload.originalId
          ? previous.items.map((item) => (item.id === payload.originalId ? nextAgent : item))
          : [...previous.items, nextAgent];
        qc.setQueryData<AgentsResponse>(qk.agents(), {
          ...previous,
          items: nextItems,
        });
      }
      return { previous };
    },
    onError: (_err, _payload, ctx) => {
      if (ctx?.previous) {
        qc.setQueryData(qk.agents(), ctx.previous);
      }
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.agents() });
    },
  });
}

export function useDeleteAgent() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) =>
      deleteAgentResponseSchema.parse(await invoke('delete_agent', { id })),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: qk.agents() });
      const previous = qc.getQueryData<AgentsResponse>(qk.agents());
      if (previous) {
        qc.setQueryData<AgentsResponse>(qk.agents(), {
          ...previous,
          items: previous.items.filter((item) => item.id !== id),
        });
      }
      return { previous };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.previous) {
        qc.setQueryData(qk.agents(), ctx.previous);
      }
    },
    onSettled: async () => {
      await qc.invalidateQueries({ queryKey: qk.agents() });
    },
  });
}

type AgentActionInput = {
  id: string;
  action: string;
  payload?: Record<string, unknown>;
};

const LIFECYCLE_ACTIONS = new Set(['start', 'stop', 'restart', 'install', 'uninstall', 'clear_agent_runtime']);

export function agentActionMutationOptions() {
  return {
    mutationFn: async ({ id, action, payload }: AgentActionInput) => {
      if (LIFECYCLE_ACTIONS.has(action)) {
        const body = payload ? { id, action, payload } : { id, action };
        return actionResponseSchema.parse(await invoke('agent_action', body));
      }

      return apiPost(`/api/agent/${id}/action`, actionResponseSchema, {
        action,
        ...(payload ?? {}),
      });
    },
  };
}

export function useAgentAction() {
  const qc = useQueryClient();
  return useMutation({
    ...agentActionMutationOptions(),
    onSuccess: async (_result, variables) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.agent(variables.id) }),
        qc.invalidateQueries({ queryKey: qk.runtimeInspector() }),
      ]);
    },
  });
}

// Ensure schemas stay imported and used in this module for stricter compile checks.
void agentsResponseSchema;
