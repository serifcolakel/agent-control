import { z } from 'zod';

export const errorResponseSchema = z.object({
  error: z.string(),
});

export const taskSchema = z.object({
  id: z.string(),
  identifier: z.string().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  status: z.string().optional(),
  state: z.string().optional(),
  priority: z.number().nullable().optional(),
  url: z.string().optional(),
  assignee: z.string().nullable().optional(),
  labels: z.array(z.string()).optional(),
  path: z.string().optional(),
});

export const agentRuntimeEnvSchema = z.record(z.string(), z.string());

export const agentTaskSourceSchema = z
  .object({
    type: z.enum(['github', 'linear', 'local']),
    path: z.string().optional(),
    repo: z.string().optional(),
    token: z.string().optional(),
    team: z.string().optional(),
    api_key: z.string().optional(),
    states: z.record(z.string(), z.unknown()).optional(),
  })
  .catchall(z.unknown());

export const agentRuntimeSchema = z
  .object({
    type: z.string().optional(),
    working_dir: z.string(),
    lock: z.string(),
    log: z.string(),
    db: z.string(),
    plist: z.string().optional(),
    env: agentRuntimeEnvSchema.optional(),
  })
  .catchall(z.unknown());

export const agentLaunchdSchema = z
  .object({
    label_prefix: z.string(),
    mode: z.enum(['daemon', 'job']),
    keep_alive: z.boolean(),
    start_interval: z.number().optional(),
  })
  .catchall(z.unknown());

export const promptResponseSchema = z.object({
  id: z.string(),
  prompt: z.string(),
});

export const promptLibraryItemSchema = z.object({
  name: z.string(),
  path: z.string(),
  content: z.string(),
});

export const promptLibraryResponseSchema = z.object({
  items: z.array(promptLibraryItemSchema),
});

export const tasksResponseSchema = z.object({
  items: z.array(taskSchema),
  source: z.string().optional(),
  error: z.string().optional(),
});

export const fsDirEntrySchema = z.object({
  name: z.string(),
  path: z.string(),
  is_dir: z.boolean(),
});

export const fsDirsResponseSchema = z.object({
  path: z.string(),
  root: z.string(),
  parent: z.string().nullable().optional(),
  items: z.array(fsDirEntrySchema),
});

export const settingsResponseSchema = z.object({
  items: z.record(z.string(), z.string()),
});

export const secretsResponseSchema = z.object({
  items: z.record(z.string(), z.string()),
});

export const runtimeEventSchema = z.object({
  event_type: z.string().nullable().optional(),
  task_identifier: z.string().nullable().optional(),
  task_title: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
});

export const runtimeInspectorItemSchema = z.object({
  id: z.string().optional(),
  db_path: z.string().nullable().optional(),
  lock_path: z.string().nullable().optional(),
  db: z.object({
    exists: z.boolean(),
    tables: z.record(z.string(), z.number().nullable()),
    last_events: z.array(runtimeEventSchema),
    error: z.string().optional(),
  }),
  lock: z.object({
    exists: z.boolean(),
    content: z.string().nullable().optional(),
  }),
});

export const runtimeInspectorResponseSchema = z.object({
  items: z.array(runtimeInspectorItemSchema),
  error: z.string().optional(),
});

export const agentSchema = z.object({
  id: z.string(),
  role: z.string().optional(),
  emoji: z.string().optional(),
  color: z.string().optional(),
  enabled: z.boolean().optional(),
  type: z.string().optional(),
  provider: z.string().optional(),
  model: z.string().optional(),
  instruction: z.string().optional(),
  timeout_seconds: z.number().optional(),
  max_tasks_per_cycle: z.number().optional(),
  cooldown_minutes_on_failure: z.number().optional(),
  skills: z.array(z.string()).optional(),
  task_source: agentTaskSourceSchema.optional(),
  states: z.record(z.string(), z.unknown()).optional(),
  runtime: agentRuntimeSchema.optional(),
  rooms: z.record(z.string(), z.string()).optional(),
  launchd: agentLaunchdSchema.optional(),
  cli_tool: z.string().optional(),
  cli_command: z.string().optional(),
});

export const agentsResponseSchema = z.object({
  items: z.array(agentSchema),
});

export const actionResponseSchema = z.object({
  ok: z.boolean().optional(),
  error: z.string().optional(),
  task_id: z.string().nullable().optional(),
});

export const updateAgentPromptResponseSchema = z.object({
  ok: z.boolean(),
  id: z.string(),
});

export const updateSettingsResponseSchema = z.object({
  ok: z.boolean(),
  items: z.record(z.string(), z.string()),
});

export const updateSecretsResponseSchema = z.object({
  ok: z.boolean(),
});

export const upsertAgentResponseSchema = z.object({
  ok: z.boolean(),
  agent: agentSchema,
});

export const deleteAgentResponseSchema = z.object({
  ok: z.boolean(),
  agent: z.object({
    ok: z.boolean(),
    id: z.string(),
  }),
});

export const improvePromptResponseSchema = z.object({
  ok: z.boolean(),
  improved_prompt: z.string(),
  model: z.string(),
});

export const legacyImportItemSchema = z.object({
  folder: z.string(),
  agent_id: z.string(),
});

export const legacyImportSkippedSchema = z.object({
  folder: z.string(),
  reason: z.string(),
});

export const importLegacyResponseSchema = z.object({
  ok: z.boolean(),
  imported: z.array(legacyImportItemSchema),
  skipped: z.array(legacyImportSkippedSchema),
  count: z.number(),
});

export const linearIssueStateSchema = z.object({
  name: z.string().nullable().optional(),
});

export const linearIssueSchema = z.object({
  id: z.string().optional(),
  title: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  state: linearIssueStateSchema.optional(),
  priority: z.number().nullable().optional(),
  error: z.string().optional(),
});

export const stateItemSchema = z.object({
  id: z.string(),
  role: z.string().optional(),
  emoji: z.string().optional(),
  color: z.string().optional(),
  status: z.string(),
  room: z.string(),
  task: z.string(),
  task_id: z.string().nullable().optional(),
  history: z.array(z.string()),
  logs: z.array(z.string()),
  active: z.boolean(),
});

export type ApiErrorResponse = z.infer<typeof errorResponseSchema>;
export type Agent = z.infer<typeof agentSchema>;
export type AgentsResponse = z.infer<typeof agentsResponseSchema>;
export type PromptResponse = z.infer<typeof promptResponseSchema>;
export type PromptLibraryItem = z.infer<typeof promptLibraryItemSchema>;
export type PromptLibraryResponse = z.infer<typeof promptLibraryResponseSchema>;
export type FsDirEntry = z.infer<typeof fsDirEntrySchema>;
export type Task = z.infer<typeof taskSchema>;
export type TasksResponse = z.infer<typeof tasksResponseSchema>;
export type RuntimeEvent = z.infer<typeof runtimeEventSchema>;
export type FsDirsResponse = z.infer<typeof fsDirsResponseSchema>;
export type SettingsResponse = z.infer<typeof settingsResponseSchema>;
export type SecretsResponse = z.infer<typeof secretsResponseSchema>;
export type RuntimeInspectorResponse = z.infer<typeof runtimeInspectorResponseSchema>;
export type UpsertAgentResponse = z.infer<typeof upsertAgentResponseSchema>;
export type DeleteAgentResponse = z.infer<typeof deleteAgentResponseSchema>;
export type ActionResponse = z.infer<typeof actionResponseSchema>;
export type ImprovePromptResponse = z.infer<typeof improvePromptResponseSchema>;
export type LegacyImportItem = z.infer<typeof legacyImportItemSchema>;
export type LegacyImportSkipped = z.infer<typeof legacyImportSkippedSchema>;
export type ImportLegacyResponse = z.infer<typeof importLegacyResponseSchema>;
export type LinearIssue = z.infer<typeof linearIssueSchema>;
export type UpdateAgentPromptResponse = z.infer<typeof updateAgentPromptResponseSchema>;
export type UpdateSettingsResponse = z.infer<typeof updateSettingsResponseSchema>;
export type UpdateSecretsResponse = z.infer<typeof updateSecretsResponseSchema>;
export type StateItem = z.infer<typeof stateItemSchema>;
