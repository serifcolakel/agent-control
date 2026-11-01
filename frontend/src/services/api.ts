/* ─── Agent Control API Client ─── */

import type {
  Agent,
  AgentState,
  ApiOk,
  CliTool,
  DocsData,
  GitProject,
  GlobalCliAgent,
  Health,
  Hook,
  PromptData,
  PromptPreview,
  RunRecord,
  RuntimeInspectEntry,
  SetupAllResponse,
  Skill,
  SysInfo,
  ToolSetupResult,
  ToolStatus,
} from "@/types";
import { getItem } from "@/utils/storage";

/* ─── Configuration ─── */

let API_BASE = "http://localhost:8080";

/** Change the API base URL at runtime. */
export function setApiBaseUrl(url: string): void {
  API_BASE = url;
}

/* ─── Error class ─── */

export class ApiError extends Error {
  public status: number;
  public error: string;

  constructor(status: number, error: string) {
    super(`API Error ${status}: ${error}`);
    this.name = "ApiError";
    this.status = status;
    this.error = error;
  }
}

/* ─── Internal request helper ─── */

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  params?: Record<string, string | number | undefined>,
  signal?: AbortSignal,
): Promise<T> {
  const url = new URL(`${API_BASE}${path}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  const secretKey = getItem("server_secret_key");
  if (secretKey) {
    headers["X-Agent-Control-Secret-Key"] = secretKey;
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new ApiError(0, err instanceof Error ? err.message : "Network error");
  }

  if (!response.ok) {
    let errorMsg = `HTTP ${response.status} ${response.statusText}`;
    try {
      const errBody: { error?: string } = await response.json();
      if (errBody.error) {
        errorMsg = errBody.error;
      }
    } catch {
      // response body is not JSON — use default message
    }
    throw new ApiError(response.status, errorMsg);
  }

  // 204 No Content or empty body
  const text = await response.text();
  if (!text) {
    return undefined as unknown as T;
  }
  return JSON.parse(text) as T;
}

/* ─── GET endpoints ─── */

export function getHealth(signal?: AbortSignal): Promise<Health> {
  return request<Health>("GET", "/api/health", undefined, undefined, signal);
}

export function getVersion(signal?: AbortSignal): Promise<{ version: string; build_date: string }> {
  return request<{ version: string; build_date: string }>("GET", "/api/version", undefined, undefined, signal);
}

export function getSysInfo(signal?: AbortSignal): Promise<SysInfo> {
  return request<SysInfo>("GET", "/api/sysinfo", undefined, undefined, signal);
}

export async function getAgents(signal?: AbortSignal): Promise<Agent[]> {
  const res = await request<{ items: Agent[] }>("GET", "/api/agents", undefined, undefined, signal);
  return res?.items || [];
}

export function getAgentStates(signal?: AbortSignal): Promise<AgentState[]> {
  return request<AgentState[]>("GET", "/api/agents/states", undefined, undefined, signal);
}

export function getAgentPrompt(id: string, signal?: AbortSignal): Promise<PromptData> {
  return request<PromptData>("GET", `/api/agents/${encodeURIComponent(id)}/prompt`, undefined, undefined, signal);
}

export function getAgentPromptPreview(id: string, signal?: AbortSignal): Promise<PromptPreview> {
  return request<PromptPreview>(
    "GET",
    `/api/agents/${encodeURIComponent(id)}/preview-prompt`,
    undefined,
    undefined,
    signal,
  );
}

export function getAgentDocs(id: string, signal?: AbortSignal): Promise<DocsData> {
  return request<DocsData>("GET", `/api/agents/${encodeURIComponent(id)}/docs`, undefined, undefined, signal);
}

export function getAgentTasks(id: string, signal?: AbortSignal): Promise<Record<string, unknown>> {
  return request<Record<string, unknown>>(
    "GET",
    `/api/agents/${encodeURIComponent(id)}/tasks`,
    undefined,
    undefined,
    signal,
  );
}

export function getAgentTaskPreview(id: string, signal?: AbortSignal): Promise<Record<string, unknown>> {
  return request<Record<string, unknown>>(
    "GET",
    `/api/agents/${encodeURIComponent(id)}/task-preview`,
    undefined,
    undefined,
    signal,
  );
}

export async function getAgentRuns(
  id: string,
  params?: { limit?: number; offset?: number },
  signal?: AbortSignal,
): Promise<RunRecord[]> {
  const res = await request<{ items: RunRecord[] }>(
    "GET",
    `/api/agents/${encodeURIComponent(id)}/runs`,
    undefined,
    params,
    signal,
  );
  return res?.items || [];
}

export function getSettings(signal?: AbortSignal): Promise<Record<string, unknown>> {
  return request<Record<string, unknown>>("GET", "/api/settings", undefined, undefined, signal);
}

export async function getCliTools(signal?: AbortSignal): Promise<CliTool[]> {
  const res = await request<{ items: CliTool[] }>("GET", "/api/settings/cli-tools", undefined, undefined, signal);
  return res?.items || [];
}

export async function getCliInstallStatus(signal?: AbortSignal): Promise<ToolStatus[]> {
  const res = await request<{ items: ToolStatus[] }>("GET", "/api/cli-install/status", undefined, undefined, signal);
  return res?.items || [];
}

export async function getSkills(signal?: AbortSignal): Promise<Skill[]> {
  const res = await request<{ items: Skill[] }>("GET", "/api/skills", undefined, undefined, signal);
  return res?.items || [];
}

export function createSkill(data: Record<string, unknown>, signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("POST", "/api/skills", data, undefined, signal);
}

export function deleteSkill(name: string, signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("DELETE", "/api/skills", undefined, { name }, signal);
}

export async function getGlobalAgents(tool?: string, signal?: AbortSignal): Promise<GlobalCliAgent[]> {
  if (tool) {
    const res = await request<{ items: GlobalCliAgent[] }>("GET", "/api/global-agents", undefined, { tool }, signal);
    return res?.items || [];
  }
  const res = await request<{ items: Record<string, GlobalCliAgent[]> }>(
    "GET",
    "/api/global-agents",
    undefined,
    undefined,
    signal,
  );
  return Object.values(res?.items || {}).flat();
}

export function saveGlobalAgent(
  data: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{ ok: boolean; agent: GlobalCliAgent }> {
  return request<{ ok: boolean; agent: GlobalCliAgent }>("POST", "/api/global-agents", data, undefined, signal);
}

export function deleteGlobalAgent(tool: string, name: string, signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("DELETE", "/api/global-agents", undefined, { tool, name }, signal);
}

export function getSecrets(signal?: AbortSignal): Promise<Record<string, string>> {
  return request<Record<string, string>>("GET", "/api/secrets", undefined, undefined, signal);
}

export async function getPrompts(signal?: AbortSignal): Promise<PromptData[]> {
  const res = await request<{ items: PromptData[] }>("GET", "/api/prompts", undefined, undefined, signal);
  return res?.items || [];
}

export function getRuntimeInspector(signal?: AbortSignal): Promise<RuntimeInspectEntry[]> {
  return request<RuntimeInspectEntry[]>("GET", "/api/runtime-inspector", undefined, undefined, signal);
}

export async function getGitProjects(signal?: AbortSignal): Promise<GitProject[]> {
  const res = await request<{ ok: boolean; projects?: GitProject[] }>(
    "GET",
    "/api/git/projects",
    undefined,
    undefined,
    signal,
  );
  return res?.projects || [];
}

export async function getHooks(agentId?: string, signal?: AbortSignal): Promise<Hook[]> {
  const res = await request<{ items: Hook[] }>(
    "GET",
    "/api/hooks",
    undefined,
    agentId !== undefined ? { agent_id: agentId } : undefined,
    signal,
  );
  return res?.items || [];
}

export function getDirectories(
  path?: string,
  signal?: AbortSignal,
): Promise<{
  path: string;
  parent: string | null;
  items: Array<{ name: string; path: string; is_dir: boolean }>;
}> {
  return request("GET", "/api/fs/dirs", undefined, path !== undefined ? { path } : undefined, signal);
}

export function resolveCliPath(tool?: string, signal?: AbortSignal): Promise<Record<string, unknown>> {
  return request<Record<string, unknown>>(
    "GET",
    "/api/resolve-cli-path",
    undefined,
    tool !== undefined ? { tool } : undefined,
    signal,
  );
}

export function getCliModels(tool?: string, provider?: string, signal?: AbortSignal): Promise<Record<string, unknown>> {
  return request<Record<string, unknown>>(
    "GET",
    "/api/cli-models",
    undefined,
    {
      ...(tool !== undefined ? { tool } : {}),
      ...(provider !== undefined ? { provider } : {}),
    },
    signal,
  );
}

/* ─── POST endpoints ─── */

export function postAgentAction(id: string, action: Record<string, unknown>, signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("POST", `/api/agent/${encodeURIComponent(id)}/action`, action, undefined, signal);
}

export function duplicateAgent(id: string, signal?: AbortSignal): Promise<Agent> {
  return request<Agent>("POST", `/api/agents/${encodeURIComponent(id)}/duplicate`, undefined, undefined, signal);
}

export function createAgent(data: Record<string, unknown>, signal?: AbortSignal): Promise<Agent> {
  return request<Agent>("POST", "/api/agents", data, undefined, signal);
}

export function setAgentPrompt(id: string, prompt: string, signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("POST", `/api/agents/${encodeURIComponent(id)}/prompt`, { prompt }, undefined, signal);
}

export function setAgentDocs(id: string, docs: string, signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("POST", `/api/agents/${encodeURIComponent(id)}/docs`, { docs }, undefined, signal);
}

export function updateSettings(data: Record<string, unknown>, signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("POST", "/api/settings", data, undefined, signal);
}

export function updateCliTools(data: Record<string, unknown>, signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("POST", "/api/settings/cli-tools", data, undefined, signal);
}

export function installCliTool(data: Record<string, unknown>, signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("POST", "/api/cli-install", data, undefined, signal);
}

export function setupCliTool(data: Record<string, unknown>, signal?: AbortSignal): Promise<ToolSetupResult> {
  return request<ToolSetupResult>("POST", "/api/cli-setup", data, undefined, signal);
}

export function setupAllCliTools(data: Record<string, unknown> = {}, signal?: AbortSignal): Promise<SetupAllResponse> {
  return request<SetupAllResponse>("POST", "/api/cli-setup-all", data, undefined, signal);
}

export function updateSecrets(data: Record<string, string>, signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("POST", "/api/secrets", data, undefined, signal);
}

export function testNotification(signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("POST", "/api/test/notification", undefined, undefined, signal);
}

export function improvePrompt(data: Record<string, unknown>, signal?: AbortSignal): Promise<Record<string, unknown>> {
  return request<Record<string, unknown>>("POST", "/api/prompt/improve", data, undefined, signal);
}

export function testProvider(id: string, signal?: AbortSignal): Promise<Record<string, unknown>> {
  return request<Record<string, unknown>>(
    "POST",
    `/api/agents/${encodeURIComponent(id)}/test-provider`,
    undefined,
    undefined,
    signal,
  );
}

export function gitCloneSync(data: Record<string, unknown>, signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("POST", "/api/git/clone-sync", data, undefined, signal);
}

export function createGitProject(data: Record<string, unknown>, signal?: AbortSignal): Promise<GitProject> {
  return request<GitProject>("POST", "/api/git/projects", data, undefined, signal);
}

export function createHook(data: Record<string, unknown>, signal?: AbortSignal): Promise<Hook> {
  return request<Hook>("POST", "/api/hooks", data, undefined, signal);
}

/* ─── PUT endpoints ─── */

export function updateHook(id: string, data: Record<string, unknown>, signal?: AbortSignal): Promise<Hook> {
  return request<Hook>("PUT", `/api/hooks/${encodeURIComponent(id)}`, data, undefined, signal);
}

export function updateAgent(id: string, data: Record<string, unknown>, signal?: AbortSignal): Promise<Agent> {
  return request<Agent>("PUT", `/api/agents/${encodeURIComponent(id)}`, data, undefined, signal);
}

/* ─── DELETE endpoints ─── */

export function deleteHook(id: string, signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("DELETE", `/api/hooks/${encodeURIComponent(id)}`, undefined, undefined, signal);
}

export function deleteAgent(id: string, signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("DELETE", `/api/agents/${encodeURIComponent(id)}`, undefined, undefined, signal);
}

export function deleteGitProject(path: string, signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("DELETE", "/api/git/projects", undefined, { path }, signal);
}

/* ─── Approvals ─── */
export function getPendingApprovals(signal?: AbortSignal): Promise<unknown[]> {
  return request<unknown[]>("GET", "/api/approvals", undefined, undefined, signal);
}

export function respondToApproval(id: string, action: "approve" | "reject", signal?: AbortSignal): Promise<ApiOk> {
  return request<ApiOk>("POST", `/api/approvals/${encodeURIComponent(id)}/respond`, { action }, undefined, signal);
}

/* ─── Analytics ─── */
export function getAnalytics(signal?: AbortSignal): Promise<Record<string, unknown>> {
  return request<Record<string, unknown>>("GET", "/api/analytics", undefined, undefined, signal);
}

/* ─── Pipelines ─── */
export function getPipelines(signal?: AbortSignal): Promise<unknown[]> {
  return request<unknown[]>("GET", "/api/pipelines", undefined, undefined, signal);
}

export function createPipeline(
  data: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{ id: string; success: boolean }> {
  return request<{ id: string; success: boolean }>("POST", "/api/pipelines", data, undefined, signal);
}

export function startPipelineRun(
  pipelineId: string,
  data: { task_title: string; task_description: string },
  signal?: AbortSignal,
): Promise<{ run_id: string; success: boolean }> {
  return request<{ run_id: string; success: boolean }>(
    "POST",
    `/api/pipelines/${encodeURIComponent(pipelineId)}/run`,
    data,
    undefined,
    signal,
  );
}
