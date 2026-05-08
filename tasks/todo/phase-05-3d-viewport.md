# Phase 5 — 3D viewport (react-three-fiber)

## Goal
Replace the CSS-perspective desk cluster with a real Three.js scene. Same retro-cyan aesthetic, with depth and lighting.

## Steps
1. `three/Office.tsx` — `<Canvas camera={{ position: [0, 2.5, 5], fov: 45 }}>`, ambient + key + rim lights, shadows enabled, constrained `OrbitControls` (no zoom past floor).
2. `three/Floor.tsx` — `<MeshReflectorMaterial>` with subtle reflection for the grid floor.
3. `three/Desk.tsx` — composite primitive: monitor (`<Box>` + `<Plane>` with `<RenderTexture>` for the screen content), keyboard, coffee mug. `useFrame` sin wave for the float animation.
4. `three/Avatar.tsx` — plane textured with a DiceBear Bottts URL; status ring as `<Torus>`, dot as `<Sphere>` with emissive material.
5. `three/Postprocessing.tsx` — `EffectComposer` with `Bloom` + a custom `Scanline` shader.
6. Hover state — raycaster picking; show `<Html>` (drei) overlay with tag/task/ID.

## Acceptance
- [ ] 60 fps on integrated GPU at 1440×900.
- [ ] Hover tooltip aligns to the desk under the cursor and disappears on leave.
- [ ] Status ring colour matches `agentStates$` pill colour for the same agent.

## Verification
- Drag-orbit smoothly; no z-fighting on screen face.
- Disable postprocessing (toggle in dev) and confirm scene still renders.
