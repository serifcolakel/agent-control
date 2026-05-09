import { create } from 'zustand';
import type { StateItem } from '@/types/api';

export type AgentsStore = {
  items: StateItem[];
  internal_setItems: (items: StateItem[]) => void;
};

export const useAgentsStore = create<AgentsStore>((set) => ({
  items: [],
  internal_setItems: (items) => set({ items }),
}));

export const selectAgentItems = (s: AgentsStore) => s.items;
export const selectActiveCount = (s: AgentsStore) => s.items.filter((item) => item.active).length;
export const selectWorkingCount = (s: AgentsStore) => s.items.filter((item) => item.status === 'Working').length;
export const selectBlockedCount = (s: AgentsStore) => s.items.filter((item) => item.status === 'Blocked').length;
export const selectEventsCount = (s: AgentsStore) => s.items.reduce((acc, item) => acc + item.logs.length, 0);
