import { create } from "zustand";

type ModalType =
  | "create-agent"
  | "edit-agent"
  | "settings"
  | "secrets"
  | "prompts"
  | "control-plane"
  | "runtime-inspector"
  | "hooks"
  | "git-projects"
  | "cli-tools"
  | "logs"
  | "prompt-editor"
  | "agent-dossier"
  | "provider-test"
  | "task-preview"
  | "task-detail"
  | "left-panel"
  | "right-panel"
  | "dir-browser";

interface ModalEntry {
  modal: ModalType;
  data: Record<string, unknown>;
}

interface UiStore {
  selectedAgentId: string | null;
  modalStack: ModalEntry[];
  sidebarOpen: boolean;
  rightSidebarOpen: boolean;
  logPanelHeight: number;

  selectAgent: (id: string | null) => void;
  openModal: (modal: ModalType, data?: Record<string, unknown>) => void;
  closeModal: () => void;
  toggleSidebar: () => void;
  toggleRightSidebar: () => void;
  setLogPanelHeight: (height: number) => void;
}

export const useUiStore = create<UiStore>((set) => ({
  selectedAgentId: null,
  modalStack: [],
  sidebarOpen: true,
  rightSidebarOpen: true,
  logPanelHeight: 220,

  selectAgent: (id) => set({ selectedAgentId: id }),

  openModal: (modal, data = {}) =>
    set((s) => {
      // dir-browser stacks on top (overlay), everything else replaces
      if (modal === "dir-browser") {
        return { modalStack: [...s.modalStack, { modal, data }] };
      }
      // Replace the top modal, or add if stack is empty
      if (s.modalStack.length > 0) {
        const newStack = [...s.modalStack];
        newStack[newStack.length - 1] = { modal, data };
        return { modalStack: newStack };
      }
      return { modalStack: [{ modal, data }] };
    }),

  closeModal: () =>
    set((s) => ({
      modalStack: s.modalStack.slice(0, -1),
    })),

  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),

  toggleRightSidebar: () => set((s) => ({ rightSidebarOpen: !s.rightSidebarOpen })),

  setLogPanelHeight: (height) => set({ logPanelHeight: height }),
}));

// Selectors for backward compatibility
export const activeModalSelector = (s: UiStore) =>
  s.modalStack.length > 0 ? s.modalStack[s.modalStack.length - 1].modal : null;

export const modalDataSelector = (s: UiStore) =>
  s.modalStack.length > 0 ? s.modalStack[s.modalStack.length - 1].data : {};
