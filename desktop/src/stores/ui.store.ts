import { create } from 'zustand';
import { persist } from 'zustand/middleware';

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

export const useUiStore = create<UiStore>()(
  persist(
    (set) => ({
      leftPanelSize: 24,
      rightPanelSize: 24,
      leftOpen: true,
      rightOpen: true,
      controlPlaneOpen: false,
      configOpen: false,
      internal_setLeftPanelSize: (size) => set({ leftPanelSize: size }),
      internal_setRightPanelSize: (size) => set({ rightPanelSize: size }),
      internal_toggleLeft: () => set((s) => ({ leftOpen: !s.leftOpen })),
      internal_toggleRight: () => set((s) => ({ rightOpen: !s.rightOpen })),
      internal_openControlPlane: () => set({ controlPlaneOpen: true }),
      internal_closeControlPlane: () => set({ controlPlaneOpen: false }),
      internal_openConfig: () => set({ configOpen: true }),
      internal_closeConfig: () => set({ configOpen: false }),
      internal_resetLayout: () =>
        set({
          leftPanelSize: 24,
          rightPanelSize: 24,
          leftOpen: true,
          rightOpen: true,
        }),
    }),
    {
      name: 'agent-ctrl-ui',
      partialize: (state) => ({
        leftPanelSize: state.leftPanelSize,
        rightPanelSize: state.rightPanelSize,
        leftOpen: state.leftOpen,
        rightOpen: state.rightOpen,
      }),
    },
  ),
);
