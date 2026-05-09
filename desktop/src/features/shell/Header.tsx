import type { ReactNode } from "react";
import {
	Clock3,
	PanelLeftClose,
	PanelRightClose,
	RotateCcw,
	ScrollText,
	SlidersHorizontal,
	SquareTerminal,
	Wrench,
} from "lucide-react";
import { InfoTip } from "@/components/InfoTip";
import { Badge } from "@/components/ui/badge";
import { Button, type ButtonProps } from "@/components/ui/button";
import { useUtcClock } from "@/features/dashboard/ClockWidget";

type HeaderProps = {
	connectionState: "connecting" | "connected" | "disconnected";
	agentCount: number;
	onControlPlane: () => void;
	onConfig: () => void;
	onPromptEditor: () => void;
	onRuntimeInspector: () => void;
	onReset: () => void;
	onToggleLeft: () => void;
	onToggleRight: () => void;
};

function ActionButton({
	label,
	onClick,
	icon,
	variant = "ghost",
}: {
	label: string;
	onClick: () => void;
	icon: ReactNode;
	variant?: ButtonProps["variant"];
}) {
	return (
		<Button
			type="button"
			variant={variant}
			size="sm"
			onClick={onClick}
			className="font-mono text-[10px] uppercase tracking-[0.18em]"
		>
			{icon}
			{label}
		</Button>
	);
}

export function Header(props: HeaderProps) {
	const clock = useUtcClock();

	return (
		<header className="border-b border-border bg-surface-low px-4 py-2">
			<div className="flex items-center gap-3">
				<div className="flex items-center gap-2">
					<img
						src="/logo.ico"
						alt="Agent Control"
						className="h-8 w-8 rounded border border-border bg-surface-high p-1.5 shadow-[0_0_18px_hsl(187_100%_75%_/_0.08)]"
					/>
					<div className="leading-none">
						<div className="font-mono text-xs uppercase tracking-[0.28em] text-primary">
							AGENT CTRL
						</div>
						<div className="mt-1 text-[10px] uppercase tracking-[0.22em] text-on-surface-muted">
							Desktop Shell
						</div>
					</div>
				</div>

				<Badge tone="muted" className="hidden sm:inline-flex">
					v0.1.0
				</Badge>

				<InfoTip content="Bu alan üst kabuktur; gerçek Control Plane modalları Phase 6 içinde taşınacak." />

				<div className="mt-2 flex gap-2 justify-center items-center pb-1 mx-auto">
					<ActionButton
						label="CONTROL PLANE"
						onClick={props.onControlPlane}
						icon={<SquareTerminal size={12} />}
					/>
					<ActionButton
						label="CONFIGURE"
						onClick={props.onConfig}
						icon={<SlidersHorizontal size={12} />}
					/>
					<ActionButton
						label="PROMPTS"
						onClick={props.onPromptEditor}
						icon={<ScrollText size={12} />}
					/>
					<ActionButton
						label="INSPECT"
						onClick={props.onRuntimeInspector}
						icon={<Wrench size={12} />}
					/>
					<ActionButton
						label="RESET"
						onClick={props.onReset}
						icon={<RotateCcw size={12} />}
						variant="secondary"
					/>
					<ActionButton
						label="TOGGLE LEFT"
						onClick={props.onToggleLeft}
						icon={<PanelLeftClose size={12} />}
					/>
					<ActionButton
						label="TOGGLE RIGHT"
						onClick={props.onToggleRight}
						icon={<PanelRightClose size={12} />}
					/>
				</div>

				<div className="ml-auto flex items-center gap-2">
					<Badge tone="default" className="hidden gap-1.5 md:inline-flex">
						<span className="inline-block h-1.5 w-1.5 rounded-full bg-primary" />
						SYS_ACTIVE: TRUE
					</Badge>
					<Badge
						tone="outline"
						className="hidden gap-1.5 tracking-[0.18em] md:inline-flex"
					>
						<Clock3 size={11} />
						UTC: {clock.time}
					</Badge>
					<Badge
						tone="outline"
						className="hidden tracking-[0.18em] lg:inline-flex"
					>
						{props.connectionState === "connected" &&
							`CONNECTED · AGENTS:${props.agentCount}`}
						{props.connectionState === "connecting" && "PROBING SSE..."}
						{props.connectionState === "disconnected" && "DISCONNECTED"}
					</Badge>
				</div>
			</div>
		</header>
	);
}
