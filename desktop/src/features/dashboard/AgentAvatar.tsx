import { useMemo } from 'react';
import type { StateItem } from '@/types/api';
import { cn } from '@/lib/utils';
import { getAgentStateTheme } from '@/features/viewport/three/state-theme';

type AgentAvatarProps = {
  item: Pick<StateItem, 'id' | 'status' | 'active'>;
  size?: number;
  className?: string;
};

export function AgentAvatar({ item, size = 56, className }: AgentAvatarProps) {
  const theme = useMemo(() => getAgentStateTheme(item), [item]);
  const seed = encodeURIComponent(item.id);

  const textureUrl = useMemo(() => {
    return `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${seed}&backgroundColor=0a1520&radius=4&size=${size}`;
  }, [seed, size]);

  return (
    <div className={cn('relative shrink-0', className)} style={{ width: size + 14, height: size + 14 }}>
      <div className="absolute inset-0 rounded-md bg-surface-high/40 blur-sm" />
      <div className="absolute inset-1 rounded-md border border-border bg-surface-low shadow-[0_0_0_1px_hsl(212_50%_2%_/_0.4)]" />
      <div className="absolute inset-2 overflow-hidden rounded-md border border-border/70 bg-[#0a1520]">
        <img src={textureUrl} alt="" className="size-full object-cover" draggable={false} />
        <div
          className={cn('pointer-events-none absolute inset-0 rounded-md border-2 transition-opacity', item.active && 'animate-ring-pulse')}
          style={{
            borderColor: theme.ringColor,
            boxShadow: item.active
              ? `0 0 0 1px ${theme.ringColor}66, inset 0 0 18px ${theme.ringColor}33`
              : `0 0 0 1px ${theme.ringColor}33`,
          }}
        />
        <span
          className={cn('absolute -right-0.5 -bottom-0.5 size-2 rounded-full border border-surface-low', item.active && 'animate-pulse-cyan')}
          style={{ backgroundColor: theme.accentColor }}
        />
      </div>
    </div>
  );
}
