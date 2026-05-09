import { useCallback } from 'react';

function clampPanelSize(value: number) {
  return Math.max(16, Math.min(40, value));
}

type PanelResizeArgs = {
  size: number;
  onResize: (size: number) => void;
};

export function usePanelResize({ size, onResize }: PanelResizeArgs) {
  const defaultSize = clampPanelSize(size);

  const handleResize = useCallback(
    (panelSize: number | string | { asPercentage: number }) => {
      const nextSize = typeof panelSize === 'number'
        ? panelSize
        : typeof panelSize === 'string'
          ? Number.parseFloat(panelSize.replace('%', ''))
          : panelSize?.asPercentage;
      if (!Number.isFinite(nextSize)) {
        return;
      }
      onResize(clampPanelSize(nextSize));
    },
    [onResize],
  );

  return {
    defaultSize,
    onResize: handleResize,
  };
}
