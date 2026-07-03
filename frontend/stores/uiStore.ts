import { create } from "zustand";

type ModalType =
  | "create-agent"
  | "edit-agent"
  | "settings"
  | "secrets"
  | "prompts"
  | "runtime-inspector"
  | "hooks"
  | "git-projects"
  | "cli-tools"
  | "logs"
  | "prompt-editor"
  | "agent-dossier";

interface UiStore {
  selectedAgentId: string | null;
  activeModal: ModalType | null;
  modalData: Record<string, unknown>;
  sidebarOpen: boolean;
  logPanelHeight: number;

  selectAgent: (id: string | null) => void;
  openModal: (modal: ModalType, data?: Record<string, unknown>) => void;
  closeModal: () => void;
  toggleSidebar: () => void;
  setLogPanelHeight: (height: number) => void;
}

export const useUiStore = create<UiStore>((set) => ({
  selectedAgentId: null,
  activeModal: null,
  modalData: {},
  sidebarOpen: true,
  logPanelHeight: 220,

  selectAgent: (id) => set({ selectedAgentId: id }),

  openModal: (modal, data = {}) =>
    set({ activeModal: modal, modalData: data }),

  closeModal: () => set({ activeModal: null, modalData: {} }),

  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),

  setLogPanelHeight: (height) => set({ logPanelHeight: height }),
}));
