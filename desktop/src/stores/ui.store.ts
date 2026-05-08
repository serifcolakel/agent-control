import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

type UiStore = {
  leftPanelSize: number;
  rightPanelSize: number;
  leftOpen: boolean;
  rightOpen: boolean;
  controlPlaneOpen: boolean;
  configOpen: boolean;
  promptEditorOpen: boolean;
  runtimeInspectorOpen: boolean;
  internal_setLeftPanelSize: (size: number) => void;
  internal_setRightPanelSize: (size: number) => void;
  internal_toggleLeft: () => void;
  internal_toggleRight: () => void;
  internal_openControlPlane: () => void;
  internal_closeControlPlane: () => void;
  internal_openConfig: () => void;
  internal_closeConfig: () => void;
  internal_openPromptEditor: () => void;
  internal_closePromptEditor: () => void;
  internal_openRuntimeInspector: () => void;
  internal_closeRuntimeInspector: () => void;
  internal_resetLayout: () => void;
};

export const defaultUiLayout = {
  leftPanelSize: 24,
  rightPanelSize: 24,
  leftOpen: true,
  rightOpen: true,
  controlPlaneOpen: false,
  configOpen: false,
  promptEditorOpen: false,
  runtimeInspectorOpen: false,
} satisfies Pick<
  UiStore,
  | 'leftPanelSize'
  | 'rightPanelSize'
  | 'leftOpen'
  | 'rightOpen'
  | 'controlPlaneOpen'
  | 'configOpen'
  | 'promptEditorOpen'
  | 'runtimeInspectorOpen'
>;

export const useUiStore = create<UiStore>()(
  persist(
    (set) => ({
  ...defaultUiLayout,
      internal_setLeftPanelSize: (size) => set({ leftPanelSize: size }),
      internal_setRightPanelSize: (size) => set({ rightPanelSize: size }),
      internal_toggleLeft: () => set((s) => ({ leftOpen: !s.leftOpen })),
      internal_toggleRight: () => set((s) => ({ rightOpen: !s.rightOpen })),
      internal_openControlPlane: () => set({ controlPlaneOpen: true }),
      internal_closeControlPlane: () => set({ controlPlaneOpen: false }),
      internal_openConfig: () => set({ configOpen: true }),
      internal_closeConfig: () => set({ configOpen: false }),
      internal_openPromptEditor: () => set({ promptEditorOpen: true }),
      internal_closePromptEditor: () => set({ promptEditorOpen: false }),
      internal_openRuntimeInspector: () => set({ runtimeInspectorOpen: true }),
      internal_closeRuntimeInspector: () => set({ runtimeInspectorOpen: false }),
      internal_resetLayout: () =>
        set(defaultUiLayout),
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
        promptEditorOpen: state.promptEditorOpen,
        runtimeInspectorOpen: state.runtimeInspectorOpen,
      }),
    },
  ),
);
