import { z } from "zod";
import type { Agent } from "@/types/api";

export const agentFormSchema = z.object({
	id: z.string().min(1, "Agent id is required"),
	role: z.string().optional(),
	provider: z.enum(["cli", "noop", "claude", "openai"]).default("cli"),
	model: z.string().optional(),
	instruction: z.string().optional(),
	runWithoutTasks: z.boolean().default(false),
	cliTool: z.enum(["codex", "claude", "gemini", "opencode"]).default("codex"),
	cliBinaryPath: z.string().optional(),
	cliCommand: z.string().min(1, "CLI command is required"),
	taskSourceType: z.enum(["local", "github", "linear", "none"]).default("local"),
	taskSourceLocal: z.string().optional(),
	taskSourceGithub: z.string().optional(),
	githubToken: z.string().optional(),
	githubTrigger: z.string().optional(),
	githubInProgress: z.string().optional(),
	githubNextState: z.string().optional(),
	githubDoneLabel: z.string().optional(),
	githubRequeueState: z.string().optional(),
	taskSourceLinear: z.string().optional(),
	linearApiKey: z.string().optional(),
	workingDir: z.string().min(1),
	launchdMode: z.enum(["daemon", "job", "cron"]).default("daemon"),
	cronExpression: z.string().optional(),
	startIntervalSeconds: z.coerce.number().int().min(0).default(0),
	labelPrefix: z.string().min(1),
}).superRefine((data, ctx) => {
	if (data.taskSourceType === "github" && (!data.taskSourceGithub || data.taskSourceGithub.trim() === "")) {
		ctx.addIssue({
			code: z.ZodIssueCode.custom,
			message: "GitHub Repo is required when GitHub is selected",
			path: ["taskSourceGithub"],
		});
	}
	if (data.taskSourceType === "local" && (!data.taskSourceLocal || data.taskSourceLocal.trim() === "")) {
		ctx.addIssue({
			code: z.ZodIssueCode.custom,
			message: "Local path is required when Local is selected",
			path: ["taskSourceLocal"],
		});
	}
	if (data.taskSourceType === "linear" && (!data.taskSourceLinear || data.taskSourceLinear.trim() === "")) {
		ctx.addIssue({
			code: z.ZodIssueCode.custom,
			message: "Linear Team is required when Linear is selected",
			path: ["taskSourceLinear"],
		});
	}
	if (data.launchdMode === "cron" && (!data.cronExpression || data.cronExpression.trim() === "")) {
		ctx.addIssue({
			code: z.ZodIssueCode.custom,
			message: "Cron Expression is required when cron mode is selected",
			path: ["cronExpression"],
		});
	}
});

export type AgentFormValues = z.infer<typeof agentFormSchema>;

export const DEFAULT_AGENT_FORM_VALUES: AgentFormValues = {
	id: "",
	role: "",
	provider: "cli",
	model: "",
	instruction: "",
	runWithoutTasks: false,
	cliTool: "codex",
	cliBinaryPath: "",
	cliCommand: "",
	taskSourceType: "local",
	taskSourceLocal: "",
	taskSourceGithub: "",
	githubToken: "",
	githubTrigger: "",
	githubInProgress: "",
	githubNextState: "",
	githubDoneLabel: "",
	githubRequeueState: "",
	taskSourceLinear: "",
	linearApiKey: "",
	workingDir: ".",
	launchdMode: "daemon",
	cronExpression: "",
	startIntervalSeconds: 0,
	labelPrefix: "com.agentctrl",
};

export function defaultCliCommand(
	tool: AgentFormValues["cliTool"],
	model: string,
) {
	const trimmedModel = model.trim();
	const modelArg = trimmedModel ? `-m ${trimmedModel}` : "";

	if (tool === "opencode") {
		return '/bin/cat "{prompt_file}" | /opt/homebrew/bin/opencode run --pure --dangerously-skip-permissions';
	}

	if (tool === "claude") {
		return `claude --print ${modelArg} --dangerously-skip-permissions "$(cat {prompt_file})"`
			.replace(/\s{2,}/g, " ")
			.trim();
	}

	if (tool === "gemini") {
		return `gemini ${modelArg} -p "$(cat {prompt_file})"`
			.replace(/\s{2,}/g, " ")
			.trim();
	}

	return `/bin/cat {prompt_file} | /Users/serifcolakel/.nvm/versions/node/v23.3.0/bin/codex exec ${modelArg || "-m {model}"} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -`;
}

export function buildAgentPayload(values: AgentFormValues): Agent {
	const taskSource: Record<string, unknown> = { type: values.taskSourceType };

	if (values.taskSourceType === "local" && values.taskSourceLocal) {
		taskSource.path = values.taskSourceLocal;
	}

	if (values.taskSourceType === "github") {
		if (values.taskSourceGithub) taskSource.repo = values.taskSourceGithub;
		if (values.githubToken) taskSource.token = values.githubToken;
		const trigger = values.githubTrigger
			?.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
		const ghStates: Record<string, unknown> = {};
		if (trigger?.length) ghStates.trigger = trigger;
		if (values.githubInProgress) ghStates.in_progress = values.githubInProgress;
		if (values.githubNextState) ghStates.next_state = values.githubNextState;
		if (values.githubDoneLabel) ghStates.done_label = values.githubDoneLabel;
		if (values.githubRequeueState)
			ghStates.requeue_state = values.githubRequeueState;
		if (Object.keys(ghStates).length) taskSource.states = ghStates;
	}

	if (values.taskSourceType === "linear") {
		if (values.taskSourceLinear) taskSource.team = values.taskSourceLinear;
		if (values.linearApiKey) taskSource.api_key = values.linearApiKey;
	}

	const states: Record<string, unknown> = {};

	return {
		id: values.id,
		role: values.role || undefined,
		provider: values.provider,
		model: values.model || undefined,
		instruction: values.instruction || undefined,
		prompt: values.instruction || undefined,
		runtime: {
			type: "rust",
			working_dir: values.workingDir,
			run_without_tasks: values.runWithoutTasks,
			db: `data/agents/${values.id || "agent"}/state.db`,
			lock: `data/agents/${values.id || "agent"}/.run.lock`,
			log: `data/agents/${values.id || "agent"}/${values.id || "agent"}.log`,
		},
		task_source: taskSource,
		launchd: {
			mode: values.launchdMode,
			cron_expression: values.cronExpression,
			label_prefix: values.labelPrefix,
			start_interval: values.startIntervalSeconds,
			keep_alive: values.launchdMode === "daemon",
		},
		start_interval_seconds: values.startIntervalSeconds,
		states,
		rooms: {},
		cli_tool: values.cliTool,
		cli_binary_path: values.cliBinaryPath,
		cli_command: values.cliCommand,
	} as unknown as Agent;
}
