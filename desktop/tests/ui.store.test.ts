import { beforeEach, describe, expect, it } from 'vitest';
import { defaultUiLayout, useUiStore } from '@/stores/ui.store';

beforeEach(() => {
  localStorage.clear();
  useUiStore.setState(useUiStore.getInitialState(), true);
});

describe('ui store', () => {
  it('starts with the default desktop shell layout', () => {
    const state = useUiStore.getState();

    expect(state.leftPanelSize).toBe(defaultUiLayout.leftPanelSize);
    expect(state.rightPanelSize).toBe(defaultUiLayout.rightPanelSize);
    expect(state.leftOpen).toBe(true);
    expect(state.rightOpen).toBe(true);
    expect(state.controlPlaneOpen).toBe(false);
    expect(state.configOpen).toBe(false);
    expect(state.promptEditorOpen).toBe(false);
    expect(state.runtimeInspectorOpen).toBe(false);
  });

  it('toggles panels and resets the layout snapshot', () => {
    const store = useUiStore.getState();

    store.internal_setLeftPanelSize(31);
    store.internal_setRightPanelSize(29);
    store.internal_toggleLeft();
    store.internal_toggleRight();
    store.internal_openControlPlane();
    store.internal_openConfig();
    store.internal_openPromptEditor();
    store.internal_openRuntimeInspector();

    expect(useUiStore.getState()).toMatchObject({
      leftPanelSize: 31,
      rightPanelSize: 29,
      leftOpen: false,
      rightOpen: false,
      controlPlaneOpen: true,
      configOpen: true,
      promptEditorOpen: true,
      runtimeInspectorOpen: true,
    });

    store.internal_resetLayout();

    expect(useUiStore.getState()).toMatchObject(defaultUiLayout);
  });
});
