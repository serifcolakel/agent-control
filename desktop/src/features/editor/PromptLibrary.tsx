import { cn } from "@/lib/utils";
import type { PromptLibraryItem } from "@/types/api";

type PromptLibraryProps = {
	libraries: PromptLibraryItem[];
	selectedIndex: number;
	isLoading: boolean;
	onSelect: (index: number) => void;
};

export function PromptLibrary({
	libraries,
	selectedIndex,
	isLoading,
	onSelect,
}: PromptLibraryProps) {
	return (
		<section className="flex min-h-0 flex-col rounded-lg border border-border bg-surface-low/80 p-4">
			<div className="mb-1 flex items-start justify-between gap-3 w-full">
				<div className="flex flex-row items-center justify-between gap-1 flex-1">
					<h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
						Prompt Library
					</h3>
				</div>
			</div>

			<div className="mb-4 text-xs text-on-surface-muted">
				Prompt dosyası seçince içerik editöre yüklenir.
			</div>

			<div className="min-h-0 space-y-2 overflow-auto pr-1">
				{isLoading && (
					<div className="text-xs text-on-surface-muted">
						loading prompt files...
					</div>
				)}
				{!isLoading && !libraries.length && (
					<div className="text-xs text-on-surface-muted">
						No prompt files found
					</div>
				)}
				{libraries.map((item, index) => {
					const selected = index === selectedIndex;

					return (
						<button
							key={item.path}
							type="button"
							onClick={() => onSelect(index)}
							className={cn(
								"w-full rounded-md border p-3 text-left transition",
								selected
									? "border-primary/50 bg-primary/10"
									: "border-border bg-surface-high/70 hover:bg-surface-high",
							)}
						>
							<div className="flex items-center gap-2">
								<div
									className={cn(
										"h-2.5 w-2.5 rounded-full border",
										selected ? "border-primary bg-primary" : "border-border",
									)}
								/>
								<div className="min-w-0 flex-1">
									<div className="truncate font-mono text-xs uppercase tracking-[0.16em] text-on-surface">
										{item.name}
									</div>
									<div className="mt-1 truncate font-mono text-[10px] text-on-surface-muted">
										{item.path}
									</div>
								</div>
							</div>
						</button>
					);
				})}
			</div>
		</section>
	);
}
