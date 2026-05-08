export const qk = {
  agents: () => ['agents'] as const,
  agent: (id: string) => ['agents', id] as const,
  agentPrompt: (id: string) => ['agents', id, 'prompt'] as const,
  agentTasks: (id: string, source?: string) => ['agents', id, 'tasks', source ?? 'default'] as const,
  fsDirs: (path?: string | null) => ['fs', 'dirs', path ?? null] as const,
  settings: () => ['settings'] as const,
  secrets: () => ['secrets'] as const,
  runtimeInspector: () => ['runtime-inspector'] as const,
};
