import { create } from "zustand";
import { ModalType } from "@/types";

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
      if (modal === ModalType.DirBrowser) {
        return { modalStack: [...s.modalStack, { modal, data }] };
      }
      if (s.modalStack.length > 0) {
        const top = s.modalStack[s.modalStack.length - 1];
        if (top.modal === modal) {
          const newStack = [...s.modalStack];
          newStack[newStack.length - 1] = { modal, data };
          return { modalStack: newStack };
        }
        return { modalStack: [...s.modalStack, { modal, data }] };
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

export const activeModalSelector = (s: UiStore) =>
  s.modalStack.length > 0 ? s.modalStack[s.modalStack.length - 1].modal : null;

export const modalDataSelector = (s: UiStore) =>
  s.modalStack.length > 0 ? s.modalStack[s.modalStack.length - 1].data : {};
