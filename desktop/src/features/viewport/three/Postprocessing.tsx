import { Bloom, EffectComposer } from "@react-three/postprocessing";

type PostprocessingProps = {
	enabled: boolean;
};

export function Postprocessing({ enabled }: PostprocessingProps) {
	if (!enabled) {
		return null;
	}

	return (
		<EffectComposer multisampling={2}>
			<Bloom
				intensity={0.92}
				luminanceThreshold={0.24}
				luminanceSmoothing={0.8}
				mipmapBlur
			/>
		</EffectComposer>
	);
}
