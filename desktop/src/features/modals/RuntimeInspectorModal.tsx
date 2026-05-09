import { RefreshCcw } from "lucide-react";
import { useRuntimeInspector } from "@/api/settings.queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { InspectorCard } from "@/features/inspector/InspectorCard";

type RuntimeInspectorModalProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
};

export function RuntimeInspectorModal({
	open,
	onOpenChange,
}: RuntimeInspectorModalProps) {
	const runtimeInspector = useRuntimeInspector(open);
	const items = runtimeInspector.data?.items ?? [];

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="!w-[min(96vw,96rem)] !max-w-none !grid-rows-[auto_minmax(0,1fr)]">
				<DialogHeader className="flex items-start justify-between gap-4">
					<div className="min-w-0">
						<DialogTitle>Runtime Inspector</DialogTitle>
						<DialogDescription>
							Agent state.db tabloları, son eventler ve lock içeriği.
						</DialogDescription>
					</div>
					<div className="flex items-center gap-2">
						<Badge tone="muted">{items.length} agents</Badge>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => runtimeInspector.refetch()}
							disabled={runtimeInspector.isFetching}
						>
							<RefreshCcw size={12} />
							Refresh
						</Button>
					</div>
				</DialogHeader>

				<DialogBody className="space-y-3 pr-1 pt-6">
					{runtimeInspector.data?.error && (
						<div className="rounded border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
							{runtimeInspector.data.error}
						</div>
					)}

					{runtimeInspector.isLoading && (
						<div className="rounded border border-border bg-surface-high/60 px-3 py-2 text-xs text-on-surface-muted">
							Loading runtime inspector...
						</div>
					)}

					<div className="grid gap-3 xl:grid-cols-2">
						{items.length
							? items.map((item) => (
									<InspectorCard
										key={
											item.id ??
											item.db_path ??
											item.lock_path ??
											"runtime-item"
										}
										item={item}
									/>
								))
							: !runtimeInspector.isLoading && (
									<div className="rounded-lg border border-border bg-surface-low/80 p-4 text-xs text-on-surface-muted">
										No runtime data yet.
									</div>
								)}
					</div>
				</DialogBody>
			</DialogContent>
		</Dialog>
	);
}
