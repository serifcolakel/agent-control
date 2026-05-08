import { useMemo } from 'react';
import { Html, useTexture } from '@react-three/drei';
import { SRGBColorSpace, type ColorRepresentation } from 'three';
import type { StateItem } from '@/types/api';
import { getAgentStateTheme } from './state-theme';

type AvatarProps = {
  item: StateItem;
  position?: [number, number, number];
  rotationY?: number;
  hovered?: boolean;
};

export function Avatar({ item, position = [0, 0, 0], rotationY = 0, hovered = false }: AvatarProps) {
  const theme = useMemo(() => getAgentStateTheme(item), [item]);
  const textureUrl = useMemo(() => {
    const seed = encodeURIComponent(item.id);
    return `https://api.dicebear.com/9.x/bottts/png?seed=${seed}&backgroundColor=07111b,0b1624,0f1c2d&radius=18`;
  }, [item.id]);

  const texture = useTexture(textureUrl);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0.82, 0.06]}>
        <planeGeometry args={[0.92, 0.92]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>

      <mesh position={[0, 0.82, 0.02]}>
        <torusGeometry args={[0.58, 0.045, 16, 40]} />
        <meshStandardMaterial
          color={theme.ringColor as ColorRepresentation}
          emissive={theme.ringColor as ColorRepresentation}
          emissiveIntensity={0.8}
          roughness={0.35}
          metalness={0.18}
        />
      </mesh>

      <mesh position={[0.47, 0.37, 0.2]}>
        <sphereGeometry args={[0.1, 18, 18]} />
        <meshStandardMaterial
          color={theme.accentColor as ColorRepresentation}
          emissive={theme.accentColor as ColorRepresentation}
          emissiveIntensity={1.5}
          roughness={0.22}
          metalness={0.05}
        />
      </mesh>

      {hovered && (
        <Html center distanceFactor={10} position={[0, 1.55, 0.2]} transform occlude={false} className="pointer-events-none">
          <div className="rounded-md border border-primary/30 bg-surface-high/95 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface shadow-[0_0_24px_hsl(187_100%_75%_/_0.16)]">
            <div className="text-primary">{item.id}</div>
            <div className="mt-1 text-on-surface-soft">{item.task || 'idle'}</div>
            <div className="mt-1 text-on-surface-muted">
              {item.role ?? 'agent'} · {item.room}
            </div>
          </div>
        </Html>
      )}
    </group>
  );
}
