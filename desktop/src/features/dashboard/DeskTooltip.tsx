import type { StateItem } from "@/types/api";
import { cn } from "@/lib/utils";
import { getAgentStateTheme } from "@/features/viewport/three/state-theme";

type DeskTooltipProps = {
	item: StateItem;
	index: number;
	className?: string;
};

function tooltipPositionClass(index: number) {
	if (index <= 1) {
		return "left-0 translate-x-0";
	}
	if (index >= 3) {
		return "right-0 left-auto translate-x-0";
	}
	return "left-1/2 -translate-x-1/2";
}

function tooltipArrowClass(index: number) {
	if (index <= 1) {
		return "left-6 -translate-x-0";
	}
	if (index >= 3) {
		return "right-6 left-auto translate-x-0";
	}
	return "left-1/2 -translate-x-1/2";
}

export function DeskTooltip({ item, index, className }: DeskTooltipProps) {
	const theme = getAgentStateTheme(item);
	const task = item.task || "Awaiting next directive";
	const taskShort = task.length > 120 ? `${task.slice(0, 117)}…` : task;
	const lastLog = item.logs?.[item.logs.length - 1] || "";
	const lastLogShort =
		lastLog.length > 86 ? `${lastLog.slice(0, 83)}…` : lastLog;

	return (
		<div
			className={cn(
				"pointer-events-none absolute bottom-[calc(100%+14px)] z-999 w-[min(280px,calc(100vw-2rem))] translate-y-1.5 border border-primary/30 bg-[#080f18]/95 px-3 py-3 opacity-0 shadow-[0_0_25px_hsl(187_100%_75%_/_0.12),0_8px_24px_rgba(0,0,0,0.5)] backdrop-blur-md transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100",
				tooltipPositionClass(index),
				className,
			)}
		>
			<div className="font-mono text-[10px] uppercase tracking-[0.18em] text-primary/60">
				Desk {index + 1} · {item.active ? "Active Node" : "Standby"}
			</div>
			<div className="mt-2 text-[11px] leading-5 text-on-surface-soft">
				{taskShort}
			</div>
			<div className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-on-surface-muted">
				ROOM {item.room}
			</div>
			{item.task_id ? (
				<div className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
					<span className="opacity-50">&gt;_</span> {item.task_id}
				</div>
			) : null}
			{lastLogShort ? (
				<div className="mt-2 rounded border border-border/60 bg-surface-high/40 px-2 py-1 font-mono text-[10px] text-on-surface-soft">
					{lastLogShort}
				</div>
			) : null}
			<div className="mt-2 flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-on-surface-muted">
				<span
					className="size-1.5 rounded-full"
					style={{ backgroundColor: item.active ? theme.accentColor : "#444" }}
				/>
				<span style={{ color: item.active ? theme.accentColor : undefined }}>
					{item.status.toUpperCase()}
				</span>
				<span className="ml-auto">{item.history.length} tasks done</span>
			</div>
			<span
				className={cn(
					"absolute top-full h-3 w-3 -translate-y-1/2 rotate-45 border-b border-r border-primary/30 bg-[#080f18]/95",
					tooltipArrowClass(index),
				)}
			/>
		</div>
	);
}
