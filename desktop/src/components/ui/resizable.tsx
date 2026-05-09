import { GripVertical } from "lucide-react";
import { Group, Panel, Separator } from "react-resizable-panels";

import { cn } from "@/lib/utils";

export const ResizablePanelGroup = Group;
export const ResizablePanel = Panel;

type ResizableHandleProps = React.ComponentProps<typeof Separator> & {
	withHandle?: boolean;
};

export function ResizableHandle({
	withHandle,
	className,
	...props
}: ResizableHandleProps) {
	return (
		<Separator
			className={cn(
				"relative flex w-px items-center justify-center bg-border/40 transition-colors hover:bg-primary/40",
				className,
			)}
			{...props}
		>
			{withHandle ? (
				<div className="z-10 flex h-4 w-3 items-center justify-center rounded-sm border border-border bg-surface-high text-on-surface-muted">
					<GripVertical className="h-3 w-3" />
				</div>
			) : null}
		</Separator>
	);
}
