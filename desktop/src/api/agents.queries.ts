import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/api/client';
import { qk } from '@/api/keys';
import { agentsResponseSchema, promptResponseSchema, tasksResponseSchema } from '@/types/api';

export function agentsQueryOptions() {
  return {
    queryKey: qk.agents(),
    queryFn: () => apiGet('/api/agents', agentsResponseSchema),
  };
}

export function useAgents() {
  return useQuery(agentsQueryOptions());
}

export function agentQueryOptions(id: string) {
  return {
    queryKey: qk.agent(id),
    queryFn: async () => {
      const res = await apiGet('/api/agents', agentsResponseSchema);
      const agent = res.items.find((item) => item.id === id);
      if (!agent) {
        throw new Error(`agent not found: ${id}`);
      }
      return agent;
    },
    enabled: id.length > 0,
  };
}

export function useAgent(id: string) {
  return useQuery(agentQueryOptions(id));
}

export function agentPromptQueryOptions(id: string) {
  return {
    queryKey: qk.agentPrompt(id),
    queryFn: () => apiGet(`/api/agents/${id}/prompt`, promptResponseSchema),
    enabled: id.length > 0,
  };
}

export function useAgentPrompt(id: string) {
  return useQuery(agentPromptQueryOptions(id));
}

export function agentTasksQueryOptions(id: string, source?: string) {
  const suffix = source ? `?source=${encodeURIComponent(source)}` : '';
  return {
    queryKey: qk.agentTasks(id, source),
    queryFn: () => apiGet(`/api/agents/${id}/tasks${suffix}`, tasksResponseSchema),
    enabled: id.length > 0,
  };
}

export function useAgentTasks(id: string, source?: string) {
  return useQuery(agentTasksQueryOptions(id, source));
}
