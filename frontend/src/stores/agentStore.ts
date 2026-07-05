import { create } from "zustand";
import type { Agent, AgentState } from "@/types";

interface AgentStore {
  agents: Agent[];
  agentStates: Map<string, AgentState>;
  loading: boolean;
  error: string | null;

  setAgents: (agents: Agent[]) => void;
  setAgentStates: (states: AgentState[]) => void;
  updateAgentState: (state: AgentState) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;

  getAgentById: (id: string) => Agent | undefined;
  getAgentState: (id: string) => AgentState | undefined;
}

export const useAgentStore = create<AgentStore>((set, get) => ({
  agents: [],
  agentStates: new Map(),
  loading: false,
  error: null,

  setAgents: (agents) => set({ agents }),

  setAgentStates: (states) => {
    const map = new Map(get().agentStates);
    for (const s of states) {
      const key = s.agent_id || s.id;
      const existing = map.get(key) || {};
      map.set(key, { ...existing, ...s });
    }
    set({ agentStates: map });
  },

  updateAgentState: (state) => {
    const map = new Map(get().agentStates);
    const key = state.agent_id || state.id;
    const existing = map.get(key) || {};
    map.set(key, { ...existing, ...state });
    set({ agentStates: map });
  },

  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),

  getAgentById: (id) => get().agents.find((a) => a.id === id),
  getAgentState: (id) => get().agentStates.get(id),
}));
