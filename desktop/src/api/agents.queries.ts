import { useQuery } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { apiGet } from '@/api/client';
import { qk } from '@/api/keys';
import { agentsResponseSchema, promptResponseSchema, tasksResponseSchema } from '@/types/api';

export function agentsQueryOptions() {
  return {
    queryKey: qk.agents(),
    queryFn: async () => agentsResponseSchema.parse(await invoke('list_agents')),
  };
}

export function useAgents() {
  return useQuery(agentsQueryOptions());
}

export function agentQueryOptions(id: string) {
  return {
    queryKey: qk.agent(id),
    queryFn: async () => {
      const res = agentsResponseSchema.parse(await invoke('list_agents'));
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
    queryFn: async () => promptResponseSchema.parse(await invoke('get_agent_prompt', { id })),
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
