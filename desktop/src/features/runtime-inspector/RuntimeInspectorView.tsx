import type { RuntimeInspectorResponse } from "@/types/api";
import { InspectorCard } from "@/features/inspector/InspectorCard";

type RuntimeInspectorViewProps = {
	data?: RuntimeInspectorResponse;
	isLoading?: boolean;
	errorText?: string;
	compact?: boolean;
};

export function RuntimeInspectorView({
	data,
	isLoading,
	errorText,
	compact = false,
}: RuntimeInspectorViewProps) {
	const items = data?.items ?? [];

	if (isLoading) {
		return (
			<div className="text-xs text-on-surface-muted">loading inspector...</div>
		);
	}

	if (!items.length) {
		return (
			<div className="space-y-2">
				{errorText ? (
					<div className="rounded border border-destructive/30 bg-destructive/10 px-2 py-1 text-xs text-destructive">
						{errorText}
					</div>
				) : null}
				<div className="text-xs text-on-surface-muted">no runtime data yet</div>
			</div>
		);
	}

	return (
		<div className={compact ? "grid gap-3" : "grid gap-3 xl:grid-cols-2"}>
			{items.map((item) => (
				<InspectorCard
					key={item.id ?? item.db_path ?? item.lock_path ?? "runtime-item"}
					item={item}
					compact={compact}
				/>
			))}
		</div>
	);
}
