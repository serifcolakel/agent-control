import { useEffect, useMemo, useState } from "react";
import { Plus, RotateCcw } from "lucide-react";
import { useAgents } from "@/api/agents.queries";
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
import { cn } from "@/lib/utils";
import { AgentForm } from "@/features/forms/AgentForm";

export type DialogOpenChangeHandler = (open: boolean) => void;

type FolderPickerRequest = {
	target: "working" | "task";
	startPath: string;
	onSelect: (path: string) => void;
};

type ControlPlaneModalProps = {
	open: boolean;
	onOpenChange: DialogOpenChangeHandler;
	onOpenFolderPicker: (args: FolderPickerRequest) => void;
	onOpenTaskDetail: (taskId: string) => void;
};

export function ControlPlaneModal({
	open,
	onOpenChange,
	onOpenFolderPicker,
	onOpenTaskDetail,
}: ControlPlaneModalProps) {
	const agentsQuery = useAgents();
	const agents = agentsQuery.data?.items ?? [];
	const [selectedAgentId, setSelectedAgentId] = useState("");
	const [isCreatingNew, setIsCreatingNew] = useState(false);

	const selectedAgent = useMemo(
		() => agents.find((item) => item.id === selectedAgentId) ?? null,
		[agents, selectedAgentId],
	);

	useEffect(() => {
		if (!open) {
			setIsCreatingNew(false);
			return;
		}
	}, [open]);

	useEffect(() => {
		if (!open) return;
		if (!selectedAgentId && !isCreatingNew && agents.length > 0) {
			setSelectedAgentId(agents[0].id);
		}
	}, [agents, open, selectedAgentId, isCreatingNew]);

	const selectAgent = (id: string) => {
		setSelectedAgentId(id);
		setIsCreatingNew(false);
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="!w-[min(94vw,88rem)] !max-w-none !grid-rows-[auto_minmax(0,1fr)]">
				<DialogHeader className="flex items-start justify-between gap-4">
					<div>
						<DialogTitle>Agent Control Plane</DialogTitle>
						<DialogDescription>
							Agent CRUD, live preview ve task source yönetimi.
						</DialogDescription>
					</div>
					<div className="flex items-center gap-2">
						<Badge tone="muted">{agents.length} agents</Badge>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => {
								setSelectedAgentId("");
								setIsCreatingNew(true);
							}}
						>
							<Plus size={12} />
							New
						</Button>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => {
								void agentsQuery.refetch();
							}}
						>
							<RotateCcw size={12} />
							Refresh
						</Button>
					</div>
				</DialogHeader>

				<DialogBody className="pt-4 pr-2">
					<div className="grid min-h-0 gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
						<section className="rounded-lg border border-border bg-surface-low/80 p-4">
							<h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
								Agents
							</h3>
							<div className="mt-3 space-y-2">
								{agentsQuery.isLoading && (
									<div className="text-xs text-on-surface-muted">
										loading agents...
									</div>
								)}
								{!agentsQuery.isLoading && !agents.length && (
									<div className="text-xs text-on-surface-muted">
										No agents found.
									</div>
								)}
								{agents.map((agent) => (
									<button
										key={agent.id}
										type="button"
										onClick={() => selectAgent(agent.id)}
										className={cn(
											"w-full rounded-md border p-3 text-left transition relative pl-6",
											selectedAgentId === agent.id
												? "border-primary/50 bg-primary/10"
												: "border-border bg-surface-high/70 hover:bg-surface-high",
										)}
									>
										<div className="font-mono text-xs uppercase tracking-[0.16em] text-on-surface">
											{agent.id}
										</div>
										<div className="mt-1 text-[10px] text-on-surface-muted">
											{agent.role ?? "agent"} ·{" "}
											{(agent.provider ?? "cli").toUpperCase()} ·{" "}
										</div>
										{/** selected circle */}
										{agent.enabled && (
											<span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-green-600" />
										)}
										{selectedAgentId === agent.id && (
											<span className="absolute top-6 left-2 h-2 w-2 rounded-full bg-primary" />
										)}
									</button>
								))}
							</div>
						</section>

						<AgentForm
							open={open}
							selectedAgent={selectedAgent}
							selectedAgentId={selectedAgentId}
							onOpenChange={onOpenChange}
							onSelectAgent={selectAgent}
							onOpenFolderPicker={onOpenFolderPicker}
							onOpenTaskDetail={onOpenTaskDetail}
						/>
					</div>
				</DialogBody>
			</DialogContent>
		</Dialog>
	);
}
