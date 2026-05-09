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
  folderPickerOpen: boolean;
  folderPickerTarget: 'working' | 'task';
  folderPickerStartPath: string;
  internal_setLeftPanelSize: (size: number) => void;
  internal_setRightPanelSize: (size: number) => void;
  internal_toggleLeft: () => void;
  internal_toggleRight: () => void;
  internal_setLeftOpen: (open: boolean) => void;
  internal_setRightOpen: (open: boolean) => void;
  internal_openControlPlane: () => void;
  internal_closeControlPlane: () => void;
  internal_openConfig: () => void;
  internal_closeConfig: () => void;
  internal_openPromptEditor: () => void;
  internal_closePromptEditor: () => void;
  internal_openRuntimeInspector: () => void;
  internal_closeRuntimeInspector: () => void;
  internal_openFolderPicker: (args: { target: 'working' | 'task'; startPath: string }) => void;
  internal_closeFolderPicker: () => void;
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
  folderPickerOpen: false,
  folderPickerTarget: 'working',
  folderPickerStartPath: '.',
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
  | 'folderPickerOpen'
  | 'folderPickerTarget'
  | 'folderPickerStartPath'
>;

export const useUiStore = create<UiStore>()(
  persist(
    (set) => ({
      ...defaultUiLayout,
      internal_setLeftPanelSize: (size) =>
        set({
          leftPanelSize: Number.isFinite(size) ? size : defaultUiLayout.leftPanelSize,
        }),
      internal_setRightPanelSize: (size) =>
        set({
          rightPanelSize: Number.isFinite(size) ? size : defaultUiLayout.rightPanelSize,
        }),
      internal_toggleLeft: () => set((s) => ({ leftOpen: !s.leftOpen })),
      internal_toggleRight: () => set((s) => ({ rightOpen: !s.rightOpen })),
      internal_setLeftOpen: (open) => set({ leftOpen: open }),
      internal_setRightOpen: (open) => set({ rightOpen: open }),
      internal_openControlPlane: () => set({ controlPlaneOpen: true }),
      internal_closeControlPlane: () => set({ controlPlaneOpen: false }),
      internal_openConfig: () => set({ configOpen: true }),
      internal_closeConfig: () => set({ configOpen: false }),
      internal_openPromptEditor: () => set({ promptEditorOpen: true }),
      internal_closePromptEditor: () => set({ promptEditorOpen: false }),
      internal_openRuntimeInspector: () => set({ runtimeInspectorOpen: true }),
      internal_closeRuntimeInspector: () => set({ runtimeInspectorOpen: false }),
      internal_openFolderPicker: ({ target, startPath }) =>
        set({
          folderPickerOpen: true,
          folderPickerTarget: target,
          folderPickerStartPath: startPath || '.',
        }),
      internal_closeFolderPicker: () =>
        set({
          folderPickerOpen: false,
          folderPickerTarget: 'working',
          folderPickerStartPath: '.',
        }),
      internal_resetLayout: () =>
        set(defaultUiLayout),
    }),
    {
      name: 'agent-ctrl-ui',
      storage: createJSONStorage(() => localStorage),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        if (!Number.isFinite(state.leftPanelSize)) {
          state.leftPanelSize = defaultUiLayout.leftPanelSize;
        }
        if (!Number.isFinite(state.rightPanelSize)) {
          state.rightPanelSize = defaultUiLayout.rightPanelSize;
        }
      },
      partialize: (state) => ({
        leftPanelSize: state.leftPanelSize,
        rightPanelSize: state.rightPanelSize,
        leftOpen: state.leftOpen,
        rightOpen: state.rightOpen,
        controlPlaneOpen: state.controlPlaneOpen,
        configOpen: state.configOpen,
        promptEditorOpen: state.promptEditorOpen,
        runtimeInspectorOpen: state.runtimeInspectorOpen,
        folderPickerOpen: state.folderPickerOpen,
        folderPickerTarget: state.folderPickerTarget,
        folderPickerStartPath: state.folderPickerStartPath,
      }),
    },
  ),
);
