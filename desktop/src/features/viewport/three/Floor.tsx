import { MeshReflectorMaterial } from '@react-three/drei';

export function Floor() {
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[18, 18]} />
        <MeshReflectorMaterial
          blur={[120, 48]}
          resolution={1024}
          mixBlur={0.6}
          mixStrength={0.28}
          roughness={0.88}
          metalness={0.12}
          color="#07111b"
          depthScale={0.25}
          minDepthThreshold={0.82}
          maxDepthThreshold={1.5}
          mirror={0.3}
        />
      </mesh>

      <mesh rotation-x={-Math.PI / 2} position={[0, 0.014, 0]} receiveShadow>
        <planeGeometry args={[18, 18, 20, 20]} />
        <meshBasicMaterial color="#48f1ff" wireframe transparent opacity={0.12} />
      </mesh>
    </group>
  );
}
