import { useEffect, useState } from "react";
import { sidecarBaseUrl } from "@/api/client";

export function App() {
	const [url, setUrl] = useState<string>("");
	const [error, setError] = useState<string>("");

	useEffect(() => {
		let active = true;
		sidecarBaseUrl()
			.then((base) => {
				if (active) setUrl(base);
			})
			.catch((err: unknown) => {
				if (active) setError(err instanceof Error ? err.message : String(err));
			});
		return () => {
			active = false;
		};
	}, []);

	if (error) {
		return (
			<div className="p-4 font-mono text-xs text-destructive">
				office.py load failed: {error}
			</div>
		);
	}

	if (!url) {
		return (
			<div className="p-4 font-mono text-xs text-on-surface-muted">
				loading office.py...
			</div>
		);
	}

	return (
		<iframe
			title="Agent Control Office"
			src={url}
			className="h-screen w-screen border-0"
		/>
	);
}
