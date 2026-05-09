import { useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, RefreshCcw, Send, Shield } from "lucide-react";
import { useSecrets } from "@/api/secrets.queries";
import { useTestNotification } from "@/api/system.mutations";
import { useSettings } from "@/api/settings.queries";
import { useUpdateSecrets, useUpdateSettings } from "@/api/settings.mutations";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import type { KvEntry } from "@/features/forms/KvRow";
import { KvList } from "@/features/forms/KvList";
import { RuntimeInspectorInline } from "@/features/inspector/RuntimeInspectorInline";

type ConfigModalProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onOpenInspector: () => void;
};

const DEFAULT_RUNTIME_SETTINGS = {
	TARGET_REPO_DIR: ".",
	AGENT_CTRL_GITHUB_REPO: "",
	AGENT_SKIP_PERMISSIONS: "true",
} as const;

const DEFAULT_RUNTIME_SECRETS = {
	LINEAR_API_KEY: "",
	GITHUB_TOKEN: "",
	OPENAI_API_KEY: "",
	ANTHROPIC_API_KEY: "",
	TELEGRAM_BOT_TOKEN: "",
	TELEGRAM_CHAT_ID: "",
} as const;

function makeRowId(key: string, prefix: "default" | "custom") {
	return `${prefix}-${key}`;
}

function buildRows(
	defaults: Record<string, string>,
	values: Record<string, string>,
): KvEntry[] {
	const rows: KvEntry[] = [];

	for (const key of Object.keys(defaults).sort((a, b) => a.localeCompare(b))) {
		rows.push({
			id: makeRowId(key, "default"),
			key,
			value: values[key] ?? defaults[key] ?? "",
			locked: true,
		});
	}

	for (const key of Object.keys(values).sort((a, b) => a.localeCompare(b))) {
		if (key in defaults) continue;
		rows.push({
			id: makeRowId(key, "custom"),
			key,
			value: values[key] ?? "",
			locked: false,
		});
	}

	return rows;
}

function rowsToObject(rows: KvEntry[]) {
	return rows.reduce<Record<string, string>>((acc, row) => {
		const key = row.key.trim();
		if (!key) return acc;
		acc[key] = row.value;
		return acc;
	}, {});
}

export function ConfigModal({
	open,
	onOpenChange,
	onOpenInspector,
}: ConfigModalProps) {
	const settingsQuery = useSettings();
	const [revealSecrets, setRevealSecrets] = useState(false);
	const revealedSecretsQuery = useSecrets(revealSecrets);
	const updateSettings = useUpdateSettings();
	const updateSecrets = useUpdateSecrets();
	const testNotificationMutation = useTestNotification();
	const [settingsRows, setSettingsRows] = useState<KvEntry[]>([]);
	const [secretsRows, setSecretsRows] = useState<KvEntry[]>([]);
	const [statusText, setStatusText] = useState("");

	useEffect(() => {
		if (!settingsQuery.data?.items) return;
		setSettingsRows(
			buildRows(DEFAULT_RUNTIME_SETTINGS, settingsQuery.data.items),
		);
	}, [settingsQuery.data?.items]);

	useEffect(() => {
		if (!revealedSecretsQuery.data?.items) return;
		setSecretsRows(
			buildRows(DEFAULT_RUNTIME_SECRETS, revealedSecretsQuery.data.items),
		);
	}, [revealedSecretsQuery.data?.items]);

	const settingsCount = useMemo(() => settingsRows.length, [settingsRows]);
	const secretsCount = useMemo(() => secretsRows.length, [secretsRows]);

	const loadRuntimeConfig = async () => {
		try {
			setStatusText("loading...");
			await Promise.all([
				settingsQuery.refetch(),
				revealedSecretsQuery.refetch(),
			]);
			setStatusText("Runtime config loaded");
		} catch (error) {
			setStatusText(
				`Load error: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	};

	const saveRuntimeConfig = async () => {
		try {
			setStatusText("saving...");
			await updateSettings.mutateAsync(rowsToObject(settingsRows));
			await updateSecrets.mutateAsync(rowsToObject(secretsRows));
			setStatusText("Runtime config saved");
		} catch (error) {
			setStatusText(
				`Config save error: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	};

	const testNotification = async () => {
		setStatusText("sending notification...");
		try {
			const response = await testNotificationMutation.mutateAsync({});

			if (response.ok === false || response.error) {
				setStatusText(`Notification error: ${response.error ?? "unknown"}`);
				return;
			}

			setStatusText("Notification sent");
		} catch (error) {
			setStatusText(
				`Notification error: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="!w-[min(100vw,88rem)] !grid-rows-[auto_minmax(0,1fr)]">
				<DialogHeader className="flex items-start justify-between gap-4">
					<div>
						<DialogTitle>Configuration</DialogTitle>
						<DialogDescription>
							Runtime settings, secrets ve inspector görünümü.
						</DialogDescription>
					</div>
					<div className="flex items-center gap-2">
						<Badge tone="muted">{settingsCount + secretsCount} kv</Badge>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={loadRuntimeConfig}
							disabled={
								settingsQuery.isFetching || revealedSecretsQuery.isFetching
							}
						>
							<RefreshCcw size={12} />
							Load
						</Button>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={saveRuntimeConfig}
							disabled={
								updateSettings.isPending ||
								updateSecrets.isPending ||
								!revealSecrets
							}
						>
							<Send size={12} />
							Save
						</Button>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={testNotification}
						>
							<Shield size={12} />
							Test notify
						</Button>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => setRevealSecrets((value) => !value)}
						>
							{revealSecrets ? <EyeOff size={12} /> : <Eye size={12} />}
							{revealSecrets ? "Hide secrets" : "Reveal secrets"}
						</Button>
					</div>
				</DialogHeader>

				<DialogBody className="space-y-3 pt-6 pr-2">
					{statusText && (
						<div className="rounded border border-border bg-surface-high/70 px-3 py-2 text-xs text-on-surface-muted">
							{statusText}
						</div>
					)}

					<div className="grid min-h-0 gap-4 xl:grid-cols-[1.2fr_1fr]">
						<section className="space-y-4 rounded-lg border border-border bg-surface-low/80 p-4">
							<div className="space-y-2">
								<div>
									<h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
										Runtime Settings
									</h3>
									<div className="mt-1 text-xs text-on-surface-muted">
										Tüm agent'lara env olarak enjekte edilen genel ayarlar.
									</div>
								</div>
								<KvList
									rows={settingsRows}
									onChange={setSettingsRows}
									addLabel="Add setting"
									emptyLabel="No settings yet."
									keyPlaceholder="SETTING_KEY"
								/>
							</div>

							<div className="space-y-2">
								<div>
									<h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
										Secrets
									</h3>
									<div className="mt-1 text-xs text-on-surface-muted">
										API anahtarları ve hassas bilgiler. Key adı sabit, value
										düzenlenebilir.
									</div>
								</div>
								<KvList
									rows={secretsRows}
									onChange={setSecretsRows}
									addLabel="Add secret"
									emptyLabel="No secrets loaded."
									keyPlaceholder="SECRET_KEY"
									valuePlaceholder={revealSecrets ? "SECRET_VALUE" : "********"}
									valueDisabled={!revealSecrets}
								/>
							</div>
						</section>

						<RuntimeInspectorInline onOpenInspector={onOpenInspector} />
					</div>
				</DialogBody>
			</DialogContent>
		</Dialog>
	);
}
