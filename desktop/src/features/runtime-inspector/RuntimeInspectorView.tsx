import {
	AlertTriangle,
	Database,
	FileClock,
	LockKeyhole,
	Table2,
} from "lucide-react";
import type { RuntimeInspectorResponse } from "@/types/api";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type RuntimeInspectorViewProps = {
	data?: RuntimeInspectorResponse;
	isLoading?: boolean;
	compact?: boolean;
};

export function RuntimeInspectorView({
	data,
	isLoading,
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
			<div className="text-xs text-on-surface-muted">no runtime data yet</div>
		);
	}

	return (
		<div
			className={cn(
				"grid gap-3",
				compact ? "grid-cols-1" : "grid-cols-1 xl:grid-cols-2",
			)}
		>
			{items.map((item) => {
				const tables = item.db?.tables ?? {};
				const tableRows = Object.entries(tables);
				return (
					<article
						key={item.id ?? item.db_path ?? item.lock_path ?? "runtime-item"}
						className="rounded-lg border border-border bg-surface-high/70 p-4"
					>
						<div className="flex items-start justify-between gap-3">
							<div className="min-w-0">
								<div className="font-mono text-xs uppercase tracking-[0.16em] text-on-surface">
									{item.id ?? "unknown-agent"}
								</div>
								<div className="mt-1 font-mono text-[10px] text-on-surface-muted">
									{item.db_path ?? "no-db-path"}
								</div>
							</div>
							<div className="flex items-center gap-2">
								<Badge tone={item.db?.exists ? "default" : "outline"}>
									{item.db?.exists ? "DB OK" : "DB MISS"}
								</Badge>
								<Badge tone={item.lock?.exists ? "default" : "outline"}>
									{item.lock?.exists ? "LOCK" : "UNLOCKED"}
								</Badge>
							</div>
						</div>

						<div className="mt-3 grid grid-cols-2 gap-2 text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
							<div className="flex items-center gap-1 rounded border border-border bg-surface-low px-2 py-1">
								<Database size={11} />
								db
							</div>
							<div className="flex items-center gap-1 rounded border border-border bg-surface-low px-2 py-1">
								<LockKeyhole size={11} />
								{item.lock?.exists ? "lock present" : "no lock"}
							</div>
							<div className="flex items-center gap-1 rounded border border-border bg-surface-low px-2 py-1">
								<Table2 size={11} />
								{tableRows.length} tables
							</div>
							<div className="flex items-center gap-1 rounded border border-border bg-surface-low px-2 py-1">
								<FileClock size={11} />
								{(
									item.db?.last_events?.[0]?.created_at ?? "no recent event"
								).slice(0, 19)}
							</div>
						</div>

						{item.db?.error && (
							<div className="mt-3 flex items-start gap-2 rounded border border-destructive/30 bg-destructive/10 p-2 text-[10px] text-destructive">
								<AlertTriangle size={12} className="shrink-0" />
								<span>{item.db.error}</span>
							</div>
						)}

						<div className="mt-3 space-y-1">
							<div className="font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
								SQLite Tables
							</div>
							<div className="max-h-28 overflow-auto rounded border border-border bg-surface-low/80 p-2 font-mono text-[10px] text-on-surface-soft">
								{tableRows.length ? (
									tableRows.map(([name, count]) => (
										<div
											key={`${item.id ?? "row"}-${name}`}
											className="flex items-center justify-between border-b border-border/50 py-1 last:border-b-0"
										>
											<span>{name}</span>
											<span className="text-primary">{count ?? "-"}</span>
										</div>
									))
								) : (
									<div className="text-[10px] text-on-surface-muted">
										No table data
									</div>
								)}
							</div>
						</div>

						<div className="mt-3 space-y-1">
							<div className="font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
								Last Events
							</div>
							<div className="max-h-40 overflow-auto rounded border border-border bg-surface-low/80 p-2">
								{(item.db?.last_events ?? []).length ? (
									item.db!.last_events.map((event, idx) => (
										<div
											key={`${item.id ?? "row"}-${idx}`}
											className="border-b border-border/50 py-1 text-[10px] text-on-surface-soft last:border-b-0"
										>
											<span className="text-primary">
												[
												{event.created_at?.split("T")[1]?.slice(0, 8) ??
													"--:--:--"}
												]
											</span>{" "}
											{event.event_type ?? "event"} ·{" "}
											{event.task_identifier ?? "-"} {event.task_title ?? ""}
										</div>
									))
								) : (
									<div className="text-[10px] text-on-surface-muted">
										No events
									</div>
								)}
							</div>
						</div>

						<div className="mt-3 space-y-1">
							<div className="font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
								Lock Content
							</div>
							<pre className="max-h-40 overflow-auto rounded border border-border bg-surface-low/80 p-2 font-mono text-[10px] text-on-surface-soft whitespace-pre-wrap">
								{item.lock?.content?.trim()
									? item.lock.content
									: "no lock content"}
							</pre>
						</div>
					</article>
				);
			})}
		</div>
	);
}
