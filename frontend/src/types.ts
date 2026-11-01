/* ─── Agent Control Backend API Types ─── */

/* Agent State (from SSE stream) */
export interface AgentState {
  id: string;
  agent_id?: string;
  active: boolean;
  status: AgentStatus;
  task_id?: string;
  task?: string;
  room?: string;
  color?: string;
  role?: string;
  emoji?: string;
  history?: string[];
  logs?: string[];
  runtime?: AgentRuntime;
}

export type AgentStatus = "Standby" | "Working" | "Idle" | "Blocked" | "Error" | "Ready" | "Offline" | "Executing";

export interface AgentRuntime {
  working_dir?: string;
  run_without_tasks?: boolean;
  lock?: string;
  log?: string;
  db?: string;
  env?: Record<string, string>;
}

/* Full Agent Config */
export interface Agent {
  id: string;
  role: string;
  emoji: string;
  color: string;
  enabled: boolean;
  type: string;
  provider: string;
  model: string;
  instruction: string;
  timeout_seconds: number;
  max_tasks_per_cycle: number;
  cooldown_minutes_on_failure: number;
  start_interval_seconds?: number;
  skills: string[];
  task_source: { type: string; path?: string; repo?: string; team?: string };
  states: Record<string, unknown>;
  runtime: AgentRuntime & {
    type: string;
    working_dir: string;
    run_without_tasks: boolean;
    lock: string;
    log: string;
    db: string;
    plist: string;
    env: Record<string, string>;
  };
  git_config: { repo: string; branch: string; target_dir: string };
  rooms: { working: string; idle: string; waiting: string };
  launchd: {
    label_prefix: string;
    mode: string;
    keep_alive: boolean;
    cron_expression?: string;
    start_interval?: number;
  };
  cli_binary_path?: string;
  cli_command?: string;
  cli_tool?: string;
  cli_agent?: string;
}

/* System Info */
export interface SysInfo {
  processes: ProcInfo[];
  opencode_active: boolean;
  cpu_pct: number;
  ram_pct: number;
  native_services: ServiceInfo[];
}

export interface ProcInfo {
  cmd: string;
  cpu: number;
  mem: number;
  pid: string;
}

export interface ServiceInfo {
  pid: string;
  status: string;
  name: string;
}

/* Health */
export interface Health {
  ok: boolean;
  agents: number;
  uptime_seconds: number;
}

/* CLI Tools */
export interface CliTool {
  id: string;
  name: string;
  default_command: string;
  models_command: string;
}

export interface ToolStatus {
  id: string;
  name: string;
  installed: boolean;
  binary_path: string;
  help: string;
  install_command: string;
  platform: string;
  has_setup?: boolean;
  setup_commands?: string[];
}

export interface SetupStep {
  success: boolean;
  command: string;
  stdout?: string;
  stderr?: string;
  exit_code: number;
  error?: string;
}

export interface ToolSetupResult {
  tool_id: string;
  name: string;
  installed: boolean;
  success: boolean;
  steps?: SetupStep[];
  error?: string;
}

export interface SetupAllResponse {
  ok: boolean;
  results: ToolSetupResult[];
}

/* Git */
export interface GitProject {
  name: string;
  repo: string;
  branch: string;
  path: string;
}

/* Hooks */
export interface Hook {
  id: string;
  agent_id: string;
  trigger: "pre" | "post" | "error" | "watch";
  hook_type: "command" | "webhook";
  command: string;
  url: string;
  headers_json: string;
  timeout: number;
  enabled: boolean;
  abort_on_fail: boolean;
  created_at: string;
  updated_at: string;
}

/* Skills */
export interface Skill {
  name: string;
  path: string;
  source: string;
  description: string;
  content: string;
}

/* Global CLI Agents */
export interface GlobalCliAgent {
  name: string;
  description: string;
  tool: string;
  content: string;
  model?: string;
  mode?: string;
  path?: string;
}

/* Run Record */
export interface RunRecord {
  task_identifier: string;
  provider: string;
  status: string;
  summary: string;
  error_text: string;
  started_at: string;
  finished_at: string;
  duration_s: number;
}

/* Dir Entry */
export interface DirEntry {
  name: string;
  path: string;
  is_dir: boolean;
}

/* Runtime Inspector */
export interface RuntimeInspectEntry {
  id: string;
  db_path: string;
  lock_path: string;
  db: {
    exists: boolean;
    tables: Record<string, number | null>;
    last_events: DbEvent[];
    error?: string;
  };
  lock: { exists: boolean; content: string };
}

export interface DbEvent {
  event_type: string;
  task_identifier: string;
  task_title: string;
  created_at: string;
}

/* Prompt / Docs */
export interface PromptData {
  id: string;
  prompt: string;
  path: string;
}

export interface DocsData {
  id: string;
  docs: string;
  path: string;
  exists: boolean;
}

export interface PromptPreview {
  agent_id: string;
  variables: { var: string; value: string; source: string }[];
  prompt_raw: string;
  prompt_rendered: string;
}

/* API Error */
export interface ApiError {
  error: string;
}

/* Generic OK response */
export interface ApiOk {
  ok: boolean;
}

export enum ModalType {
  CreateAgent = "create-agent",
  EditAgent = "edit-agent",
  Settings = "settings",
  Secrets = "secrets",
  Prompts = "prompts",
  ControlPlane = "control-plane",
  RuntimeInspector = "runtime-inspector",
  Hooks = "hooks",
  GitProjects = "git-projects",
  CliTools = "cli-tools",
  GlobalAgents = "global-agents",
  Logs = "logs",
  PromptEditor = "prompt-editor",
  AgentDossier = "agent-dossier",
  ProviderTest = "provider-test",
  TaskPreview = "task-preview",
  TaskDetail = "task-detail",
  LeftPanel = "left-panel",
  RightPanel = "right-panel",
  DirBrowser = "dir-browser",
  Analytics = "analytics",
  Pipelines = "pipelines",
  CliDocsHelp = "cli-docs-help",
}
