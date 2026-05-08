import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

type UiStore = {
  leftPanelSize: number;
  rightPanelSize: number;
  leftOpen: boolean;
  rightOpen: boolean;
  controlPlaneOpen: boolean;
  configOpen: boolean;
  internal_setLeftPanelSize: (size: number) => void;
  internal_setRightPanelSize: (size: number) => void;
  internal_toggleLeft: () => void;
  internal_toggleRight: () => void;
  internal_openControlPlane: () => void;
  internal_closeControlPlane: () => void;
  internal_openConfig: () => void;
  internal_closeConfig: () => void;
  internal_resetLayout: () => void;
};

const defaultLayout = {
  leftPanelSize: 24,
  rightPanelSize: 24,
  leftOpen: true,
  rightOpen: true,
  controlPlaneOpen: false,
  configOpen: false,
} satisfies Pick<
  UiStore,
  'leftPanelSize' | 'rightPanelSize' | 'leftOpen' | 'rightOpen' | 'controlPlaneOpen' | 'configOpen'
>;

export const useUiStore = create<UiStore>()(
  persist(
    (set) => ({
      ...defaultLayout,
      internal_setLeftPanelSize: (size) => set({ leftPanelSize: size }),
      internal_setRightPanelSize: (size) => set({ rightPanelSize: size }),
      internal_toggleLeft: () => set((s) => ({ leftOpen: !s.leftOpen })),
      internal_toggleRight: () => set((s) => ({ rightOpen: !s.rightOpen })),
      internal_openControlPlane: () => set({ controlPlaneOpen: true }),
      internal_closeControlPlane: () => set({ controlPlaneOpen: false }),
      internal_openConfig: () => set({ configOpen: true }),
      internal_closeConfig: () => set({ configOpen: false }),
      internal_resetLayout: () =>
        set(defaultLayout),
    }),
    {
      name: 'agent-ctrl-ui',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        leftPanelSize: state.leftPanelSize,
        rightPanelSize: state.rightPanelSize,
        leftOpen: state.leftOpen,
        rightOpen: state.rightOpen,
        controlPlaneOpen: state.controlPlaneOpen,
        configOpen: state.configOpen,
      }),
    },
  ),
);
