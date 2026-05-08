import type { StateItem } from '@/types/api';
import { cn } from '@/lib/utils';
import { DeskTooltip } from '@/features/dashboard/DeskTooltip';
import { Workstation } from '@/features/dashboard/Workstation';

type Desk3DProps = {
  item: StateItem;
  index: number;
  lean: number;
  phase: number;
  hovered: boolean;
  onHoverChange: (id: string | null) => void;
  onOpenDossier: (agentId: string) => void;
};

export function Desk3D({ item, index, lean, phase, hovered, onHoverChange, onOpenDossier }: Desk3DProps) {
  return (
    <button
      type="button"
      onClick={() => onOpenDossier(item.id)}
      onPointerEnter={() => onHoverChange(item.id)}
      onPointerLeave={() => onHoverChange(null)}
      className={cn(
        'desk-3d group relative inline-flex flex-col items-center border-0 bg-transparent p-0 text-left outline-none transition-[filter,transform] duration-200 hover:z-20 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        'animate-float-desk',
      )}
      style={{ animationDelay: `${-phase}s` }}
    >
      <DeskTooltip item={item} index={index} />
      <Workstation item={item} lean={lean} hovered={hovered} />
      <div className="desk-badge absolute right-0 top-0 font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
        D{index + 1}
      </div>
    </button>
  );
}
