import { useState } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import type { StateItem } from "@/types/api";
import { useRuntimeInspector } from "@/api/settings.queries";
import { Footer } from "@/features/shell/Footer";
import { Header } from "@/features/shell/Header";
import { DeskScene } from "@/features/dashboard/DeskScene";
import { SystemMonitor } from "@/features/dashboard/left/SystemMonitor";
import { AgentProcesses } from "@/features/dashboard/left/AgentProcesses";
import { NativeServices } from "@/features/dashboard/left/NativeServices";
import { Sessions } from "@/features/dashboard/left/Sessions";
import { GitStatus } from "@/features/dashboard/left/GitStatus";
import { AgentStateList } from "@/features/dashboard/right/AgentStateList";
import { EventLog } from "@/features/dashboard/center/EventLog";
import { MusicWidget } from "@/features/dashboard/center/MusicWidget";
import { RuntimeInspectorView } from "@/features/runtime-inspector/RuntimeInspectorView";
import { useUiStore } from "@/stores/ui.store";
import { AgentControlPlaneDialog } from "@/features/agent-control-plane/AgentControlPlaneDialog";
import { ConfigurationDialog } from "@/features/configuration/ConfigurationDialog";
import { PromptEditorDialog } from "@/features/prompt-editor/PromptEditorDialog";
import { RuntimeInspectorDialog } from "@/features/runtime-inspector/RuntimeInspectorDialog";
import { FolderPickerDialog } from "@/features/folder-picker/FolderPickerDialog";
import { DossierDialog } from "@/features/dossier/DossierDialog";
import { TaskDetailDialog } from "@/features/task-detail/TaskDetailDialog";

type AppShellProps = {
	status: "probing" | "ready" | "error";
	connectionState: "connecting" | "connected" | "disconnected";
	agentCount: number;
	liveStates: StateItem[];
	errorText: string | null;
};

type FolderPickerRequest = {
	startPath: string;
	onSelect: (path: string) => void;
};

export function AppShell(props: AppShellProps) {
	const runtimeInspector = useRuntimeInspector();
	const leftPanelSize = useUiStore((s) => s.leftPanelSize);
	const rightPanelSize = useUiStore((s) => s.rightPanelSize);
	const leftOpen = useUiStore((s) => s.leftOpen);
	const rightOpen = useUiStore((s) => s.rightOpen);
	const controlPlaneOpen = useUiStore((s) => s.controlPlaneOpen);
	const configOpen = useUiStore((s) => s.configOpen);
	const promptEditorOpen = useUiStore((s) => s.promptEditorOpen);
	const runtimeInspectorOpen = useUiStore((s) => s.runtimeInspectorOpen);
	const setLeft = useUiStore((s) => s.internal_setLeftPanelSize);
	const setRight = useUiStore((s) => s.internal_setRightPanelSize);
	const toggleLeft = useUiStore((s) => s.internal_toggleLeft);
	const toggleRight = useUiStore((s) => s.internal_toggleRight);
	const reset = useUiStore((s) => s.internal_resetLayout);
	const openControlPlane = useUiStore((s) => s.internal_openControlPlane);
	const closeControlPlane = useUiStore((s) => s.internal_closeControlPlane);
	const openConfig = useUiStore((s) => s.internal_openConfig);
	const closeConfig = useUiStore((s) => s.internal_closeConfig);
	const openPromptEditor = useUiStore((s) => s.internal_openPromptEditor);
	const closePromptEditor = useUiStore((s) => s.internal_closePromptEditor);
	const openRuntimeInspector = useUiStore(
		(s) => s.internal_openRuntimeInspector,
	);
	const closeRuntimeInspector = useUiStore(
		(s) => s.internal_closeRuntimeInspector,
	);
	const [folderPickerRequest, setFolderPickerRequest] =
		useState<FolderPickerRequest | null>(null);
	const [dossierAgentId, setDossierAgentId] = useState("");
	const [taskDetailId, setTaskDetailId] = useState("");

	const openFolderPicker = (request: FolderPickerRequest) => {
		setFolderPickerRequest(request);
	};

	return (
		<div className="grid h-full grid-rows-[var(--header-h)_minmax(0,1fr)_var(--footer-h)] bg-surface font-sans text-on-surface">
			<Header
				connectionState={props.connectionState}
				agentCount={props.agentCount}
				onControlPlane={openControlPlane}
				onConfig={openConfig}
				onPromptEditor={openPromptEditor}
				onRuntimeInspector={openRuntimeInspector}
				onReset={reset}
				onToggleLeft={toggleLeft}
				onToggleRight={toggleRight}
			/>

			<div className="min-h-0">
				<Group orientation="horizontal" className="h-full min-h-0">
					{leftOpen && (
						<>
							<Panel
								defaultSize={`${leftPanelSize}%`}
								minSize="16%"
								maxSize="40%"
								onResize={(panelSize) => setLeft(panelSize.asPercentage)}
							>
								<aside className="flex h-full min-h-0 flex-col gap-3 overflow-auto border-r border-border bg-surface-low p-4">
									<SystemMonitor />
									<AgentProcesses />
									<NativeServices />
									<Sessions />
									<GitStatus />
								</aside>
							</Panel>
							<Separator className="w-px bg-border/40 transition-colors hover:bg-primary/40" />
						</>
					)}

				<Panel minSize="30%" className="min-w-0">
					<section className="relative flex h-full min-h-0 flex-col overflow-hidden bg-surface">
						<div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_hsl(187_100%_75%_/_0.06),_transparent_55%)]" />
						<div className="absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,_hsl(187_100%_75%_/_0.35),transparent)] animate-scanline" />
						<div className="relative flex min-h-0 flex-1 flex-col gap-3 p-4">
							<div className="grid min-h-0 flex-[1.15] gap-3 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
								<DeskScene onOpenDossier={setDossierAgentId} />

								<section className="flex min-h-0 flex-col rounded-lg border border-border bg-surface-low/80 p-4 shadow-[0_14px_45px_hsl(212_50%_2%_/_0.24)]">
									<div className="mb-3 flex items-center justify-between gap-3">
										<div>
											<h2 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">
												Runtime Inspector
											</h2>
											<div className="mt-1 text-xs text-on-surface-muted">
												SQLite tabloları, son eventler ve lock içeriği.
											</div>
										</div>
										<button
											type="button"
											onClick={() => runtimeInspector.refetch()}
											className="inline-flex items-center gap-2 rounded-md border border-border bg-surface-high px-2 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-on-surface-soft transition-colors hover:border-primary/50 hover:text-primary"
										>
											Refresh
										</button>
									</div>
									<div className="min-h-0 flex-1 overflow-auto pr-1">
										<RuntimeInspectorView
											data={runtimeInspector.data}
											isLoading={runtimeInspector.isLoading}
										/>
									</div>
								</section>
							</div>

							<div className="grid min-h-0 flex-[0.95] gap-3 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
								<MusicWidget />
								<EventLog liveStates={props.liveStates} />
							</div>
						</div>
					</section>
				</Panel>

					{rightOpen && (
						<>
							<Separator className="w-px bg-border/40 transition-colors hover:bg-primary/40" />
							<Panel
								defaultSize={`${rightPanelSize}%`}
								minSize="16%"
								maxSize="40%"
								onResize={(panelSize) => setRight(panelSize.asPercentage)}
							>
								<aside className="h-full min-h-0 overflow-hidden border-l border-border bg-surface-low p-4">
							<AgentStateList
										onOpenDossier={setDossierAgentId}
									/>
								</aside>
							</Panel>
						</>
					)}
				</Group>
			</div>

			<Footer health={props.status} />

			<AgentControlPlaneDialog
				open={controlPlaneOpen}
				onOpenChange={(open) =>
					open ? openControlPlane() : closeControlPlane()
				}
				onOpenFolderPicker={openFolderPicker}
				onOpenTaskDetail={(taskId) => {
					setTaskDetailId(taskId);
				}}
			/>

			<ConfigurationDialog
				open={configOpen}
				onOpenChange={(open) => (open ? openConfig() : closeConfig())}
				onOpenInspector={openRuntimeInspector}
			/>

			<PromptEditorDialog
				open={promptEditorOpen}
				onOpenChange={(open) =>
					open ? openPromptEditor() : closePromptEditor()
				}
			/>

			<RuntimeInspectorDialog
				open={runtimeInspectorOpen}
				onOpenChange={(open) =>
					open ? openRuntimeInspector() : closeRuntimeInspector()
				}
			/>

			<FolderPickerDialog
				open={folderPickerRequest !== null}
				startPath={folderPickerRequest?.startPath ?? "."}
				onOpenChange={(open) => {
					if (!open) setFolderPickerRequest(null);
				}}
				onSelect={(path) => {
					folderPickerRequest?.onSelect(path);
					setFolderPickerRequest(null);
				}}
			/>

			<DossierDialog
				open={dossierAgentId.length > 0}
				agentId={dossierAgentId}
				onOpenChange={(open) => {
					if (!open) setDossierAgentId("");
				}}
			/>

			<TaskDetailDialog
				open={taskDetailId.length > 0}
				issueId={taskDetailId}
				onOpenChange={(open) => {
					if (!open) setTaskDetailId("");
				}}
			/>
		</div>
	);
}
