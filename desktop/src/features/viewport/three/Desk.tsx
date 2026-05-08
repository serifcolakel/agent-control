import { useMemo, useRef } from 'react';
import { Html, Box, Plane, RenderTexture, Text } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { type Group } from 'three';
import type { StateItem } from '@/types/api';
import { Avatar } from './Avatar';
import { getAgentStateTheme } from './state-theme';

type DeskProps = {
  item: StateItem;
  position: [number, number, number];
  rotationY?: number;
  phase?: number;
  hovered?: boolean;
  onHoverChange: (id: string | null) => void;
};

export function Desk({ item, position, rotationY = 0, phase = 0, hovered = false, onHoverChange }: DeskProps) {
  const groupRef = useRef<Group | null>(null);
  const theme = useMemo(() => getAgentStateTheme(item), [item]);

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    const float = Math.sin(clock.getElapsedTime() * 1.6 + phase) * 0.035;
    groupRef.current.position.y = position[1] + float;
  });

  const handlePointer = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    onHoverChange(item.id);
  };

  const handleLeave = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    onHoverChange(null);
  };

  return (
    <group ref={groupRef} position={position} rotation={[0, rotationY, 0]}>
      <mesh
        position={[0, 0.88, 0.05]}
        onPointerOver={handlePointer}
        onPointerMove={handlePointer}
        onPointerOut={handleLeave}
      >
        <boxGeometry args={[2.5, 1.75, 1.95]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      <group>
        <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.1, 0.22, 1.3]} />
          <meshStandardMaterial color="#0b1827" roughness={0.92} metalness={0.06} />
        </mesh>

        <Box position={[0, 0.92, -0.16]} args={[1.55, 0.98, 0.12]} castShadow receiveShadow>
          <meshStandardMaterial color="#08111b" roughness={0.86} metalness={0.08} />
        </Box>

        <mesh position={[0, 0.97, -0.09]} castShadow receiveShadow>
          <boxGeometry args={[1.42, 0.82, 0.03]} />
          <meshStandardMaterial color="#050b12" roughness={0.35} metalness={0.02} />
        </mesh>

        <Plane args={[1.28, 0.68]} position={[0, 0.98, -0.03]}>
          <meshBasicMaterial toneMapped={false} attach="material">
            <RenderTexture attach="map">
              <color attach="background" args={['#07111b']} />
              <ambientLight intensity={1.45} />
              <directionalLight position={[2, 2, 4]} intensity={1.8} />
              <Text position={[0, 0.18, 0]} fontSize={0.18} color="#5eead4" anchorX="center" anchorY="middle">
                {item.id}
              </Text>
              <Text position={[0, -0.02, 0]} fontSize={0.1} color="#d5f9ff" anchorX="center" anchorY="middle" maxWidth={1.05}>
                {item.task || 'Awaiting next directive'}
              </Text>
              <Text position={[0, -0.26, 0]} fontSize={0.08} color="#8aa0b8" anchorX="center" anchorY="middle">
                {item.role ?? 'agent'} · {item.room}
              </Text>
            </RenderTexture>
          </meshBasicMaterial>
        </Plane>

        <mesh position={[0, 0.48, -0.08]} castShadow receiveShadow>
          <boxGeometry args={[0.36, 0.68, 0.06]} />
          <meshStandardMaterial color="#091521" roughness={0.7} metalness={0.12} />
        </mesh>

        <mesh position={[0, 0.18, 0.28]} castShadow receiveShadow>
          <boxGeometry args={[1.2, 0.08, 0.48]} />
          <meshStandardMaterial color="#112133" roughness={0.82} metalness={0.08} />
        </mesh>

        <mesh position={[0.55, 0.27, 0.28]} castShadow receiveShadow>
          <cylinderGeometry args={[0.12, 0.13, 0.24, 16]} />
          <meshStandardMaterial color="#d7e7f7" roughness={0.46} metalness={0.02} />
        </mesh>

        <mesh position={[0.67, 0.29, 0.28]} rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
          <torusGeometry args={[0.09, 0.015, 10, 18]} />
          <meshStandardMaterial color="#d7e7f7" roughness={0.4} metalness={0.02} />
        </mesh>

        <Avatar item={item} position={[-1.05, -0.02, 0.08]} rotationY={-0.15} hovered={hovered} />

        {hovered && (
          <Html center distanceFactor={8} position={[0, 1.5, 0.18]} transform occlude={false} className="pointer-events-none">
            <div className="rounded-md border border-primary/25 bg-surface-high/95 px-3 py-2 text-[10px] uppercase tracking-[0.16em] text-on-surface shadow-[0_0_24px_hsl(187_100%_75%_/_0.16)]">
              <div className="flex items-center gap-2">
                <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: theme.accentColor }} />
                <span className="text-primary">{item.status}</span>
              </div>
              <div className="mt-1 text-on-surface-soft">{item.task}</div>
              <div className="mt-1 text-on-surface-muted">{item.id}</div>
            </div>
          </Html>
        )}
      </group>
    </group>
  );
}
