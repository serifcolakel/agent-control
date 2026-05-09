import { useEffect, useMemo, useState } from "react";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useImprovePrompt, useSavePrompt } from "@/api/prompt.mutations";
import { usePromptLibrary } from "@/api/prompts.queries";
import { usePromptSuggestions } from "@/api/prompt-suggestions";
import {
	defaultImproveInstruction,
	usePromptStore,
} from "@/stores/prompt.store";
import { PromptLibrary } from "@/features/editor/PromptLibrary";
import { PromptTextarea } from "@/features/editor/PromptTextarea";
import { SuggestionPanel } from "@/features/editor/SuggestionPanel";
import { normalizePromptSuggestions } from "@/features/prompt-editor/prompt-suggestions";

type PromptEditorModalProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
};

export function PromptEditorModal({
	open,
	onOpenChange,
}: PromptEditorModalProps) {
	const promptLibrariesQuery = usePromptLibrary();
	const promptSuggestionsQuery = usePromptSuggestions();
	const libraries = promptLibrariesQuery.data?.items ?? [];
	const promptSuggestions = promptSuggestionsQuery.promptSuggestions;
	const selectedPromptLibraryIdx = usePromptStore(
		(state) => state.selectedPromptLibraryIdx,
	);
	const selectedPromptSuggestionIdx = usePromptStore(
		(state) => state.selectedPromptSuggestionIdx,
	);
	const promptDraft = usePromptStore((state) => state.promptDraft);
	const improveInstruction = usePromptStore(
		(state) => state.improveInstruction,
	);
	const setSelectedPromptLibraryIdx = usePromptStore(
		(state) => state.internal_setSelectedPromptLibraryIdx,
	);
	const setSelectedPromptSuggestionIdx = usePromptStore(
		(state) => state.internal_setSelectedPromptSuggestionIdx,
	);
	const setPromptDraft = usePromptStore(
		(state) => state.internal_setPromptDraft,
	);
	const setImproveInstruction = usePromptStore(
		(state) => state.internal_setImproveInstruction,
	);
	const improvePrompt = useImprovePrompt();
	const savePrompt = useSavePrompt();
	const [suggestionName, setSuggestionName] = useState("");
	const [suggestionText, setSuggestionText] = useState("");
	const [model, setModel] = useState("openrouter/auto");
	const [status, setStatus] = useState("");

	const selectedLibrary = useMemo(
		() => libraries[selectedPromptLibraryIdx] ?? libraries[0],
		[libraries, selectedPromptLibraryIdx],
	);
	const currentSuggestion =
		promptSuggestions[selectedPromptSuggestionIdx] ?? promptSuggestions[0];
	const abortImprovePrompt = improvePrompt.abortCurrent;

	useEffect(() => {
		if (!open) {
			abortImprovePrompt?.();
			return;
		}
		if (selectedLibrary && !promptDraft) {
			setPromptDraft(selectedLibrary.content || "");
		}
	}, [abortImprovePrompt, open, promptDraft, selectedLibrary, setPromptDraft]);

	useEffect(() => {
		if (!open || !selectedLibrary) return;
		if (selectedPromptLibraryIdx >= libraries.length) {
			setSelectedPromptLibraryIdx(0);
			return;
		}
		setPromptDraft(selectedLibrary.content || "");
	}, [
		libraries.length,
		open,
		selectedLibrary,
		selectedPromptLibraryIdx,
		setPromptDraft,
		setSelectedPromptLibraryIdx,
	]);

	useEffect(() => {
		const normalized = normalizePromptSuggestions(promptSuggestions);
		if (!normalized.length) return;
		if (selectedPromptSuggestionIdx >= normalized.length) {
			setSelectedPromptSuggestionIdx(0);
		}
	}, [
		promptSuggestions,
		selectedPromptSuggestionIdx,
		setSelectedPromptSuggestionIdx,
	]);

	useEffect(() => {
		if (currentSuggestion) {
			setSuggestionName(currentSuggestion.name);
			setSuggestionText(currentSuggestion.text);
		}
	}, [currentSuggestion]);

	const applyPrompt = () => {
		setStatus("Prompt draft stored");
		onOpenChange(false);
	};

	const persistSuggestions = async (
		nextSuggestions: typeof promptSuggestions,
	) => {
		await savePrompt.mutateAsync({ suggestions: nextSuggestions });
	};

	const insertSuggestion = () => {
		const text = promptDraft
			? `${promptDraft}\n\n${suggestionText || currentSuggestion?.text || ""}`
			: suggestionText || currentSuggestion?.text || "";
		setPromptDraft(text);
	};

	const replaceSuggestion = () => {
		setPromptDraft(suggestionText || currentSuggestion?.text || "");
	};

	const newSuggestion = async () => {
		const next = [
			...promptSuggestions,
			{ name: `Suggestion ${promptSuggestions.length + 1}`, text: "" },
		];
		await persistSuggestions(next);
		setSelectedPromptSuggestionIdx(next.length - 1);
		setSuggestionName(next[next.length - 1].name);
		setSuggestionText("");
	};

	const saveSuggestion = async () => {
		const idx = selectedPromptSuggestionIdx;
		const next = promptSuggestions.length ? [...promptSuggestions] : [];
		const name = suggestionName.trim() || `Suggestion ${idx + 1}`;
		const text = suggestionText;
		if (!next[idx]) {
			next[idx] = { name, text };
		} else {
			next[idx] = { name, text };
		}
		await persistSuggestions(next);
		setSelectedPromptSuggestionIdx(idx);
	};

	const deleteSuggestion = async () => {
		if (promptSuggestions.length <= 1) return;
		const next = promptSuggestions.filter(
			(_, index) => index !== selectedPromptSuggestionIdx,
		);
		const nextIndex = Math.max(0, selectedPromptSuggestionIdx - 1);
		await persistSuggestions(next);
		setSelectedPromptSuggestionIdx(nextIndex);
	};

	const improve = async () => {
		if (!promptDraft.trim()) return;
		setStatus("Improving prompt...");
		try {
			const response = await improvePrompt.mutateAsync({
				prompt: promptDraft,
				model,
				improve_instruction: improveInstruction || defaultImproveInstruction,
			});
			const improvedPrompt = response.improved_prompt.trim();
			setPromptDraft(improvedPrompt);
			setSuggestionText(improvedPrompt);
			if (currentSuggestion) {
				const next = promptSuggestions.map((item, index) =>
					index === selectedPromptSuggestionIdx
						? {
								name: suggestionName.trim() || currentSuggestion.name,
								text: improvedPrompt,
							}
						: item,
				);
				await persistSuggestions(next);
			}
			setStatus(`Prompt improved with ${response.model}`);
		} catch (error) {
			if (error instanceof Error && error.name === "AbortError") {
				return;
			}
			setStatus(error instanceof Error ? error.message : String(error));
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="!w-[min(96vw,96rem)] !max-w-none !grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
				<DialogHeader className="flex items-start justify-between gap-4">
					<div>
						<DialogTitle>Prompt Editor</DialogTitle>
						<DialogDescription>
							Prompt library, editable draft ve AI improve akışı.
						</DialogDescription>
					</div>
				</DialogHeader>

				<DialogBody className="pt-4">
					<div className="grid min-h-0 h-full gap-4 overflow-hidden xl:grid-cols-[280px_minmax(0,1fr)_360px]">
					<PromptLibrary
						libraries={libraries}
						selectedIndex={selectedPromptLibraryIdx}
						isLoading={promptLibrariesQuery.isLoading}
						onSelect={(index) => {
							setSelectedPromptLibraryIdx(index);
							setPromptDraft(libraries[index]?.content || "");
						}}
					/>

					<PromptTextarea
						value={promptDraft}
						selectedName={selectedLibrary?.name ?? "none"}
						onChange={setPromptDraft}
						onReset={() => setPromptDraft(selectedLibrary?.content || "")}
						onInsertSuggestion={insertSuggestion}
						onReplaceSuggestion={replaceSuggestion}
						onApply={applyPrompt}
						status={status}
					/>

					<SuggestionPanel
						suggestions={promptSuggestions}
						selectedIndex={selectedPromptSuggestionIdx}
						suggestionName={suggestionName}
						suggestionText={suggestionText}
						model={model}
						improveInstruction={improveInstruction}
						isImproving={improvePrompt.isPending}
						onSelectSuggestion={(index) => {
							setSelectedPromptSuggestionIdx(index);
							const suggestion = promptSuggestions[index];
							if (suggestion) {
								setSuggestionName(suggestion.name);
								setSuggestionText(suggestion.text);
							}
						}}
						onSuggestionNameChange={setSuggestionName}
						onSuggestionTextChange={setSuggestionText}
						onModelChange={setModel}
						onImproveInstructionChange={setImproveInstruction}
						onNewSuggestion={() => {
							void newSuggestion();
						}}
						onSaveSuggestion={() => {
							void saveSuggestion();
						}}
						onDeleteSuggestion={() => {
							void deleteSuggestion();
						}}
						onImprove={() => {
							void improve();
						}}
					/>
					</div>
				</DialogBody>
			</DialogContent>
		</Dialog>
	);
}
