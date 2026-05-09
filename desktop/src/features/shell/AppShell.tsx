import { useEffect, useRef, useState } from "react";
import { useUiVersion } from "@/hooks/useUiVersion";
import { Footer } from "@/features/shell/Footer";
import { Header } from "@/features/shell/Header";
import { DeskScene } from "@/features/dashboard/DeskScene";
import { SystemMonitor } from "@/features/dashboard/left/SystemMonitor";
import { Sessions } from "@/features/dashboard/left/Sessions";
import { GitStatus } from "@/features/dashboard/left/GitStatus";
import { AgentStateList } from "@/features/dashboard/right/AgentStateList";
import { EventLog } from "@/features/dashboard/EventLog";
import { useUiStore } from "@/stores/ui.store";
import { AgentControlPlaneDialog } from "@/features/agent-control-plane/AgentControlPlaneDialog";
import { ConfigurationDialog } from "@/features/configuration/ConfigurationDialog";
import { PromptEditorModal } from "@/features/modals/PromptEditorModal";
import { RuntimeInspectorModal } from "@/features/modals/RuntimeInspectorModal";
import { FolderPickerModal } from "@/features/modals/FolderPickerModal";
import { DossierModal } from "@/features/modals/DossierModal";
import { TaskModal } from "@/features/modals/TaskModal";
import { usePanelResize } from "@/hooks/use-panel-resize";
import {
	ResizableHandle,
	ResizablePanel,
	ResizablePanelGroup,
} from "@/components/ui/resizable";

type AppShellProps = {
	status: "probing" | "ready" | "error";
	connectionState: "connecting" | "connected" | "disconnected";
	agentCount: number;
	errorText: string | null;
};

type FolderPickerRequest = {
	target: "working" | "task";
	startPath: string;
	onSelect: (path: string) => void;
};

function PanelShell({
	title,
	subtitle,
	children,
}: {
	title: string;
	subtitle: string;
	children: React.ReactNode;
}) {
	return (
		<section className="flex h-full min-h-0 flex-col rounded-2xl border border-border bg-surface-low/90 p-3">
			<div className="mb-2">
				<div className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">
					{subtitle}
				</div>
				<div className="mt-0.5 font-display text-sm font-semibold text-on-surface">
					{title}
				</div>
			</div>
			<div className="min-h-0 flex-1 overflow-auto">{children}</div>
		</section>
	);
}

function LeftColumn() {
	return (
		<PanelShell title="Operations" subtitle="System + Sessions + Git">
			<div className="flex min-h-0 flex-col gap-2.5">
				<SystemMonitor />
				<Sessions />
				<GitStatus />
			</div>
		</PanelShell>
	);
}

function RightColumn({
	onOpenDossier,
}: { onOpenDossier: (agentId: string) => void }) {
	return (
		<PanelShell title="Agent Feed" subtitle="Live State">
			<AgentStateList onOpenDossier={onOpenDossier} />
		</PanelShell>
	);
}

function CenterColumn({
	errorText,
	onOpenDossier,
}: {
	errorText: string | null;
	onOpenDossier: (agentId: string) => void;
}) {
	return (
		<section className="flex h-full min-h-0 flex-col rounded-[24px] border border-border bg-surface-low/92 p-3 lg:min-w-[400px]">
			{errorText ? (
				<div className="my-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
					{errorText}
				</div>
			) : null}

			<ResizablePanelGroup
				key={`layout-both-${errorText}`}
				orientation="vertical"
				className="gap-y-4 w-full"
			>
				<ResizablePanel defaultSize="75%" minSize="50%">
					<DeskScene onOpenDossier={onOpenDossier} className="h-full" />
				</ResizablePanel>
				<ResizableHandle
					withHandle
					className="w-full border-none h-[2px] cursor-row-resize"
				/>
				<ResizablePanel defaultSize="25%" minSize="15%">
					<EventLog />
				</ResizablePanel>
			</ResizablePanelGroup>
		</section>
	);
}

export function AppShell(props: AppShellProps) {
	const uiVersion = useUiVersion();
	const initialVersion = useRef<number | null>(null);
	const [isCompact, setIsCompact] = useState(false);
	const [layoutResetKey, setLayoutResetKey] = useState(0);
	const leftPanelSize = useUiStore((s) => s.leftPanelSize);
	const rightPanelSize = useUiStore((s) => s.rightPanelSize);
	const leftOpen = useUiStore((s) => s.leftOpen);
	const rightOpen = useUiStore((s) => s.rightOpen);
	const controlPlaneOpen = useUiStore((s) => s.controlPlaneOpen);
	const configOpen = useUiStore((s) => s.configOpen);
	const promptEditorOpen = useUiStore((s) => s.promptEditorOpen);
	const runtimeInspectorOpen = useUiStore((s) => s.runtimeInspectorOpen);
	const folderPickerOpen = useUiStore((s) => s.folderPickerOpen);
	const folderPickerTarget = useUiStore((s) => s.folderPickerTarget);
	const folderPickerStartPath = useUiStore((s) => s.folderPickerStartPath);
	const setLeft = useUiStore((s) => s.internal_setLeftPanelSize);
	const setRight = useUiStore((s) => s.internal_setRightPanelSize);
	const setLeftOpen = useUiStore((s) => s.internal_setLeftOpen);
	const setRightOpen = useUiStore((s) => s.internal_setRightOpen);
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
	const openFolderPickerState = useUiStore((s) => s.internal_openFolderPicker);
	const closeFolderPickerState = useUiStore(
		(s) => s.internal_closeFolderPicker,
	);
	const [folderPickerOnSelect, setFolderPickerOnSelect] = useState<
		((path: string) => void) | null
	>(null);
	const [dossierAgentId, setDossierAgentId] = useState("");
	const [taskDetailId, setTaskDetailId] = useState("");
	const leftPanelResize = usePanelResize({
		size: leftPanelSize,
		onResize: setLeft,
	});
	const rightPanelResize = usePanelResize({
		size: rightPanelSize,
		onResize: setRight,
	});

	useEffect(() => {
		const nextVersion = uiVersion.data?.version ?? 0;
		if (!nextVersion) return;
		if (initialVersion.current === null) {
			initialVersion.current = nextVersion;
			return;
		}
		if (nextVersion !== initialVersion.current) {
			window.location.reload();
		}
	}, [uiVersion.data?.version]);

	useEffect(() => {
		if (typeof window === "undefined") return;
		const media = window.matchMedia("(max-width: 1180px)");
		const apply = () => setIsCompact(media.matches);
		apply();
		if (typeof media.addEventListener === "function") {
			media.addEventListener("change", apply);
		} else if (typeof media.addListener === "function") {
			media.addListener(apply);
		}
		return () => {
			if (typeof media.removeEventListener === "function") {
				media.removeEventListener("change", apply);
			} else if (typeof media.removeListener === "function") {
				media.removeListener(apply);
			}
		};
	}, []);

	const openFolderPicker = (request: FolderPickerRequest) => {
		setFolderPickerOnSelect(() => request.onSelect);
		openFolderPickerState({
			target: request.target,
			startPath: request.startPath,
		});
	};

	const handleResetLayout = () => {
		reset();
		setLayoutResetKey((value) => value + 1);
	};

	const handleToggleLeft = () => {
		if (isCompact && !leftOpen) setRightOpen(false);
		setLeftOpen(!leftOpen);
	};

	const handleToggleRight = () => {
		if (isCompact && !rightOpen) setLeftOpen(false);
		setRightOpen(!rightOpen);
	};

	const centerColumn = (
		<CenterColumn
			errorText={props.errorText}
			onOpenDossier={setDossierAgentId}
		/>
	);

	const renderDesktopLayout = () => {
		if (leftOpen && rightOpen) {
			return (
				<ResizablePanelGroup
					key={`layout-both-${layoutResetKey}`}
					orientation="horizontal"
					className="h-full rounded-2xl gap-x-4"
				>
					<ResizablePanel defaultSize="24%" minSize="18%">
						<LeftColumn />
					</ResizablePanel>
					<ResizableHandle withHandle />
					<ResizablePanel defaultSize="52%" minSize="34%">
						{centerColumn}
					</ResizablePanel>
					<ResizableHandle withHandle />
					<ResizablePanel defaultSize="24%" minSize="18%">
						<RightColumn onOpenDossier={setDossierAgentId} />
					</ResizablePanel>
				</ResizablePanelGroup>
			);
		}

		if (leftOpen) {
			return (
				<ResizablePanelGroup
					key={`layout-left-${layoutResetKey}`}
					orientation="horizontal"
					className="h-full rounded-2xl"
				>
					<ResizablePanel
						defaultSize={`${Math.max(24, leftPanelResize.defaultSize)}%`}
						minSize="18%"
						onResize={leftPanelResize.onResize}
					>
						<LeftColumn />
					</ResizablePanel>
					<ResizableHandle withHandle />
					<ResizablePanel defaultSize="76%" minSize="42%">
						{centerColumn}
					</ResizablePanel>
				</ResizablePanelGroup>
			);
		}

		if (rightOpen) {
			return (
				<ResizablePanelGroup
					key={`layout-right-${layoutResetKey}`}
					orientation="horizontal"
					className="h-full rounded-2xl"
				>
					<ResizablePanel defaultSize="76%" minSize="42%">
						{centerColumn}
					</ResizablePanel>
					<ResizableHandle withHandle />
					<ResizablePanel
						defaultSize={`${Math.max(24, rightPanelResize.defaultSize)}%`}
						minSize="18%"
						onResize={rightPanelResize.onResize}
					>
						<RightColumn onOpenDossier={setDossierAgentId} />
					</ResizablePanel>
				</ResizablePanelGroup>
			);
		}

		return <div className="h-full min-h-0">{centerColumn}</div>;
	};

	return (
		<div className="grid h-full grid-rows-[auto_minmax(0,1fr)_var(--footer-h)] bg-surface text-on-surface">
			<Header
				connectionState={props.connectionState}
				agentCount={props.agentCount}
				onControlPlane={openControlPlane}
				onConfig={openConfig}
				onPromptEditor={openPromptEditor}
				onRuntimeInspector={openRuntimeInspector}
				onReset={handleResetLayout}
				onToggleLeft={handleToggleLeft}
				onToggleRight={handleToggleRight}
			/>

			<div className="min-h-0 overflow-hidden p-3 lg:p-4">
				{isCompact ? (
					<div className="flex h-full min-h-0 flex-col gap-4 overflow-auto">
						{leftOpen ? <LeftColumn /> : null}
						<div className="min-h-[680px]">{centerColumn}</div>
						{rightOpen ? (
							<RightColumn onOpenDossier={setDossierAgentId} />
						) : null}
					</div>
				) : (
					renderDesktopLayout()
				)}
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

			<PromptEditorModal
				open={promptEditorOpen}
				onOpenChange={(open) =>
					open ? openPromptEditor() : closePromptEditor()
				}
			/>

			<RuntimeInspectorModal
				open={runtimeInspectorOpen}
				onOpenChange={(open) =>
					open ? openRuntimeInspector() : closeRuntimeInspector()
				}
			/>

			<FolderPickerModal
				open={folderPickerOpen}
				target={folderPickerTarget}
				startPath={folderPickerStartPath}
				onOpenChange={(open) => {
					if (!open) {
						closeFolderPickerState();
						setFolderPickerOnSelect(null);
					}
				}}
				onSelect={(path) => {
					folderPickerOnSelect?.(path);
					closeFolderPickerState();
					setFolderPickerOnSelect(null);
				}}
			/>

			<DossierModal
				open={dossierAgentId.length > 0}
				agentId={dossierAgentId}
				onOpenChange={(open) => {
					if (!open) setDossierAgentId("");
				}}
			/>

			<TaskModal
				open={taskDetailId.length > 0}
				issueId={taskDetailId}
				onOpenChange={(open) => {
					if (!open) setTaskDetailId("");
				}}
			/>
		</div>
	);
}
