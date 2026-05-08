import React, { useMemo } from 'react';
import { extend, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { BlendFunction, Effect, EffectAttribute, type Pass } from 'postprocessing';
import { Uniform } from 'three';

type ScanlineProps = {
  blendFunction?: BlendFunction;
  opacity?: number;
  strength?: number;
  density?: number;
};

const ScanlineShader = /* glsl */ `
  uniform float time;
  uniform float strength;
  uniform float density;

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    float linePhase = uv.y * resolution.y * density + time * 42.0;
    float lineMask = 0.5 + 0.5 * sin(linePhase);
    float scan = smoothstep(0.18, 1.0, lineMask);
    float vignette = smoothstep(0.98, 0.28, distance(uv, vec2(0.5)));
    vec3 color = inputColor.rgb;
    color *= mix(1.0 - strength, 1.0, scan);
    color *= mix(0.92, 1.0, vignette);
    outputColor = vec4(color, inputColor.a);
  }
`;

class ScanlineEffectImpl extends Effect {
  private readonly time: Uniform<number>;

  constructor({
    blendFunction = BlendFunction.OVERLAY,
    opacity = 1,
    strength = 0.12,
    density = 1.25,
  }: ScanlineProps = {}) {
    const time = new Uniform(0);
    super('ScanlineEffect', ScanlineShader, {
      blendFunction,
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map<string, Uniform<number>>([
        ['time', time],
        ['strength', new Uniform(strength)],
        ['density', new Uniform(density)],
      ]),
    });
    this.time = time;
    (this as any).blendMode.opacity.value = opacity;
  }

  update(_: unknown, __: unknown, deltaTime: number) {
    this.time.value += deltaTime;
  }
}

function wrapEffect<T extends new (...args: any[]) => Effect | Pass>(effect: T, defaults?: ScanlineProps) {
  const componentKey = `agentCtrl/${effect.name}`;
  let registered = false;

  return function WrappedEffect({ blendFunction = defaults?.blendFunction, opacity = defaults?.opacity, ...props }: ScanlineProps) {
    const camera = useThree((state) => state.camera);

    if (!registered) {
      extend({ [componentKey]: effect } as any);
      registered = true;
    }

    const args = useMemo(() => [{ ...defaults, ...props }], [JSON.stringify(props)]);
    return React.createElement(componentKey, {
      camera,
      'blendMode-blendFunction': blendFunction,
      'blendMode-opacity-value': opacity,
      args,
    });
  };
}

const Scanline = wrapEffect(ScanlineEffectImpl, {
  blendFunction: BlendFunction.OVERLAY,
  opacity: 0.85,
  strength: 0.11,
  density: 1.2,
});

type PostprocessingProps = {
  enabled: boolean;
};

export function Postprocessing({ enabled }: PostprocessingProps) {
  if (!enabled) {
    return null;
  }

  return (
    <EffectComposer multisampling={2}>
      <Bloom intensity={0.92} luminanceThreshold={0.24} luminanceSmoothing={0.8} mipmapBlur />
      <Scanline />
    </EffectComposer>
  );
}
