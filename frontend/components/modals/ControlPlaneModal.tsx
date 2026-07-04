import { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
  useWindowDimensions,
} from "react-native";
import {
  createAgent,
  deleteAgent,
  getAgents,
  getAgentStates,
  getAgentPrompt,
  getAgentDocs,
  setAgentPrompt,
  setAgentDocs,
  getCliInstallStatus,
  getSkills,
  resolveCliPath,
} from "@/services/api";
import { useAgentStore } from "@/stores/agentStore";
import type { Skill, ToolStatus } from "@/types";
import { t } from "@/i18n";

interface ControlPlaneModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

const PROVIDERS = ["cli", "claude", "noop"] as const;
const CLI_TOOLS = ["codex", "claude", "gemini", "opencode", "copilot"] as const;
const LAUNCHD_MODES = ["daemon", "job", "cron"] as const;
const TASK_SOURCES = ["local", "none"] as const;

const SKILL_HINTS: Record<string, string> = {
  "tdd": "Test-driven development",
  "zustand": "State management",
  "shadcn": "shadcn/ui components",
  "tailwind-v4-shadcn": "Tailwind v4 + shadcn",
  "frontend-design": "UI/UX design",
  "grill-me": "Plan stress-test",
};

export default function ControlPlaneModal({ onClose }: ControlPlaneModalProps) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;
  const { agents, agentStates, setAgents, setAgentStates } = useAgentStore();

  const [selectedId, setSelectedId] = useState<string | null>(null);

  // === Form fields (exactly matching office.html) ===
  const [agentId, setAgentId] = useState("");
  const [role, setRole] = useState("");
  const [emoji, setEmoji] = useState("🤖");
  const [color, setColor] = useState("#81ECFF");
  const [provider, setProvider] = useState<string>("cli");
  const [cliTool, setCliTool] = useState("opencode");
  const [cliBinaryPath, setCliBinaryPath] = useState("");
  const [cliCommand, setCliCommand] = useState("");
  const [model, setModel] = useState("");
  const [launchdMode, setLaunchdMode] = useState("daemon");
  const [startInterval, setStartInterval] = useState("60");
  const [cronExpression, setCronExpression] = useState("");
  const [labelPrefix, setLabelPrefix] = useState("com.agentctrl");
  const [workingDir, setWorkingDir] = useState(".");

  // Git Repo Sync
  const [gitRepo, setGitRepo] = useState("");
  const [showGitSection, setShowGitSection] = useState(false);
  const [gitBranch, setGitBranch] = useState("main");
  const [gitTargetDir, setGitTargetDir] = useState("");
  const [gitSyncStatus, setGitSyncStatus] = useState("Ready");

  // Task Source + Runner
  const [taskSource, setTaskSource] = useState<string>("local");
  const [taskPath, setTaskPath] = useState("data/tasks");
  const [pythonBin, setPythonBin] = useState("/usr/bin/python3");
  const [runnerPath, setRunnerPath] = useState("runner.py");
  const [runWithoutTasks, setRunWithoutTasks] = useState(false);
  const [agentDocs, setAgentDocs] = useState("");
  const [promptInstruction, setPromptInstruction] = useState("");
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [availableSkills, setAvailableSkills] = useState<Skill[]>([]);
  const [expandedSkill, setExpandedSkill] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [cliStatus, setCliStatus] = useState<ToolStatus[]>([]);

  const fetchLatestAgents = useCallback(async () => {
    try {
      const [updatedAgents, updatedStates] = await Promise.all([
        getAgents(),
        getAgentStates().catch(() => []),
      ]);
      setAgents(updatedAgents);
      setAgentStates(updatedStates);
    } catch (e) {
      console.warn("Failed to refresh agents list in control plane", e);
    }
  }, [setAgents, setAgentStates]);

  const loadSkills = useCallback(async () => {
    try {
      const skills = await getSkills();
      setAvailableSkills(skills);
    } catch (e) {
      console.warn("Failed to load skills", e);
    }
  }, []);

  const generateDefaultCommand = useCallback(async (tool: string, mdl: string) => {
    const modelArg = mdl.trim() ? `-m ${mdl.trim()}` : "";
    try {
      const data: any = await resolveCliPath(tool);
      if (data.command) {
        return data.command.replace("{model_arg}", modelArg);
      }
      if (data.binary) {
        return `/bin/cat "{prompt_file}" | "${data.binary}" exec ${modelArg || "-m {model}"} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -`;
      }
    } catch {}  // eslint-disable-line no-empty
    return `/bin/cat "{prompt_file}" | ${tool} exec ${modelArg || "-m {model}"} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -`;
  }, []);

  useEffect(() => {
    fetchLatestAgents();
    getCliInstallStatus().then(setCliStatus).catch(() => {});
    loadSkills();
  }, [fetchLatestAgents, loadSkills]);

  const resetForm = () => {
    setSelectedId(null);
    setAgentId(""); setRole(""); setEmoji("🤖"); setColor("#81ECFF");
    setProvider("cli"); setCliTool("opencode"); setCliBinaryPath(""); setCliCommand("");
    setModel(""); setLaunchdMode("daemon"); setStartInterval("60"); setCronExpression("");
    setLabelPrefix("com.agentctrl"); setWorkingDir(".");
    setGitRepo(""); setGitBranch("main"); setGitTargetDir(""); setGitSyncStatus("Ready");
    setTaskSource("local"); setTaskPath("data/tasks");
    setPythonBin("/usr/bin/python3"); setRunnerPath("runner.py");
    setRunWithoutTasks(false); setAgentDocs(""); setPromptInstruction(""); setSelectedSkills([]);
    setStatusMsg(null);
  };

  const handleSelectAgent = async (id: string) => {
    const agent = agents.find((a) => a.id === id);
    if (!agent) return;
    setSelectedId(id);
    setAgentId(agent.id);
    setRole(agent.role || "");
    setEmoji(agent.emoji || "🤖");
    setColor(agent.color || "#81ECFF");
    setProvider(agent.provider || "cli");
    const tool = agent.cli_tool || "opencode";
    setCliTool(tool);
    setCliBinaryPath(agent.cli_binary_path || "");
    setModel(agent.model || "");
    setWorkingDir(agent.runtime?.working_dir || ".");
    setLaunchdMode(agent.launchd?.mode || "daemon");
    setStartInterval(String(agent.launchd?.start_interval || 60));
    setCronExpression(agent.launchd?.cron_expression || "");
    setLabelPrefix(agent.launchd?.label_prefix || "com.agentctrl");
    setTaskSource(agent.task_source?.type || "local");
    setTaskPath(
      agent.task_source?.type === "local"
        ? agent.task_source?.path || ""
        : agent.task_source?.repo || ""
    );
    setPythonBin(agent.runtime?.python_bin || "/usr/bin/python3");
    setRunnerPath(agent.runtime?.runner_path || "runner.py");
    setRunWithoutTasks(agent.runtime?.run_without_tasks || false);
    setGitRepo(agent.git_config?.repo || "");
    setGitBranch(agent.git_config?.branch || "main");
    setGitTargetDir(agent.git_config?.target_dir || "");
    setSelectedSkills(agent.skills || []);
    setStatusMsg(null);

    // Set CLI command: use saved value or auto-generate
    if (agent.cli_command) {
      setCliCommand(agent.cli_command);
    } else {
      const generated = await generateDefaultCommand(tool, agent.model || "");
      setCliCommand(generated);
    }

    try {
      const p = await getAgentPrompt(id);
      setPromptInstruction(p.prompt || "");
    } catch {
      setPromptInstruction("");
    }

    try {
      const d = await getAgentDocs(id);
      setAgentDocs(d.docs || "");
    } catch {
      setAgentDocs("");
    }
  };

  const handleSave = async () => {
    if (!agentId.trim() || !role.trim()) {
      setStatusMsg({ text: "Agent ID and Role are required.", ok: false });
      return;
    }
    setSaving(true);
    setStatusMsg(null);
    const payload = {
      id: agentId.trim(),
      role: role.trim(),
      emoji: emoji.trim(),
      color: color.trim(),
      provider,
      model: model.trim() || undefined,
      enabled: true,
      cli_binary_path: cliBinaryPath.trim() || undefined,
      cli_tool: cliTool.trim(),
      cli_command: cliCommand.trim() || undefined,
      runtime: {
        working_dir: workingDir.trim() || ".",
        run_without_tasks: runWithoutTasks,
        python_bin: pythonBin.trim() || "/usr/bin/python3",
        runner_path: runnerPath.trim() || "runner.py",
      },
      skills: selectedSkills,
      task_source: {
        type: taskSource,
        path: taskSource === "local" ? taskPath.trim() : undefined,
      },
      git_config: { repo: gitRepo.trim(), branch: gitBranch.trim() || "main", target_dir: gitTargetDir.trim() },
      launchd: {
        mode: launchdMode,
        label_prefix: labelPrefix.trim() || "com.agentctrl",
        keep_alive: true,
        start_interval: launchdMode !== "cron" ? parseInt(startInterval) || 60 : undefined,
        cron_expression: launchdMode === "cron" ? cronExpression.trim() || undefined : undefined,
      },
    };
    try {
      const res: any = await createAgent(payload);
      if (res?.error) throw new Error(res.error);
      const savedId = res?.agent?.id || agentId;

      if (promptInstruction) {
        await setAgentPrompt(savedId, promptInstruction).catch(() => {});
      }
      if (agentDocs) {
        await setAgentDocs(savedId)
      }

      await fetchLatestAgents();
      setSelectedId(savedId);
      setStatusMsg({ text: "Agent configuration saved successfully.", ok: true });
    } catch (err: any) {
      setStatusMsg({ text: err?.message || "Failed to save agent settings", ok: false });
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = () => {
    setSelectedId(null);
    setAgentId(`${agentId}-copy`);
    setStatusMsg({ text: "Duplicating. Review ID and click SAVE to commit.", ok: true });
  };

  const handleDelete = async () => {
    if (!selectedId) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await deleteAgent(selectedId);
      if ((res as any)?.error) throw new Error((res as any).error);
      await fetchLatestAgents();
      resetForm();
    } catch (err: any) {
      setStatusMsg({ text: err?.message || "Failed to delete agent node", ok: false });
    } finally {
      setSaving(false);
    }
  };

  const toggleSkill = (name: string) => {
    setSelectedSkills((prev) =>
      prev.includes(name) ? prev.filter((s) => s !== name) : [...prev, name]
    );
  };

  const cliBadge = cliStatus.find((c) => c.name === cliTool);

  const pickDirectory = useCallback(async (): Promise<string | null> => {
    try {
      if (typeof window !== "undefined" && (window as any).showDirectoryPicker) {
        const handle = await (window as any).showDirectoryPicker();
        return handle.name;
      }
    } catch {
    }
    return null;
  }, []);

  const handleBrowseWorkingDir = useCallback(async () => {
    const dir = await pickDirectory();
    if (dir) setWorkingDir(dir);
  }, [pickDirectory, setWorkingDir]);

  const handleBrowseTaskDir = useCallback(async () => {
    const dir = await pickDirectory();
    if (dir) setTaskPath(dir);
  }, [pickDirectory, setTaskPath]);

  return (
    <View style={[styles.ctrlGrid, !isDesktop && styles.ctrlGridMobile]}>
      {/* ─── COL 1: Agent List ─── */}
      <View style={[styles.col1, !isDesktop && styles.colFull]}>
        <View style={styles.colActions}>
          <Pressable style={styles.btnPrimary} onPress={resetForm}>
            <Text style={styles.btnPrimaryText}>+ NEW</Text>
          </Pressable>
          <Pressable style={styles.btnSecondary} onPress={fetchLatestAgents}>
            <Text style={styles.btnSecondaryText}>↺ REFRESH</Text>
          </Pressable>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
          {agents.length === 0 && (
            <Text style={styles.emptyHint}>No agents configured.</Text>
          )}
          {agents.map((a) => {
            const isSelected = selectedId === a.id;
            const state = agentStates.get(a.id);
            const active = state?.active || false;
            return (
              <Pressable
                key={a.id}
                style={[styles.agentRow, isSelected && styles.agentRowActive]}
                onPress={() => handleSelectAgent(a.id)}
              >
                <Text style={styles.agentEmoji}>{a.emoji || "🤖"}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.agentName} numberOfLines={1}>{a.id}</Text>
                  <Text style={styles.agentSub} numberOfLines={1}>{a.role || "Agent"}</Text>
                </View>
                <View style={[styles.dot, { backgroundColor: active ? "#10B981" : "#8899AA" }]} />
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* ─── COL 2: Basic + Advanced Config ─── */}
      <ScrollView style={[styles.col2, !isDesktop && styles.colFull]} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
        <CtrlRow label="ID">
          <TextInput
            style={[styles.input, styles.mono]}
            value={agentId}
            onChangeText={setAgentId}
            placeholder="e.g. dev-agent"
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!selectedId}
          />
        </CtrlRow>

        <CtrlRow label="Role">
          <TextInput
            style={styles.input}
            value={role}
            onChangeText={setRole}
            placeholder="e.g. Developer Agent"
            placeholderTextColor="#4A5568"
          />
        </CtrlRow>

        <CtrlRow label={t("agent.provider")}>
          <View style={styles.pillRow}>
            {PROVIDERS.map((p) => (
              <Pressable
                key={p}
                style={[styles.pill, provider === p && styles.pillActive]}
                onPress={() => setProvider(p)}
              >
                <Text style={[styles.pillText, provider === p && styles.pillTextActive]}>{p}</Text>
              </Pressable>
            ))}
          </View>
        </CtrlRow>

        <CtrlRow label="CLI Tool">
          <View style={styles.rowWithBadge}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}>
              <View style={styles.pillRow}>
                {CLI_TOOLS.map((t) => (
                  <Pressable
                    key={t}
                    style={[styles.pill, cliTool === t && styles.pillActive]}
                    onPress={async () => {
                      setCliTool(t);
                      const generated = await generateDefaultCommand(t, model);
                      setCliCommand(generated);
                    }}
                  >
                    <Text style={[styles.pillText, cliTool === t && styles.pillTextActive]}>{t}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
            {cliBadge && (
              <View style={[styles.cliBadge, { backgroundColor: cliBadge.installed ? "rgba(16,185,129,0.12)" : "rgba(255,113,108,0.1)" }]}>
                <Text style={[styles.cliBadgeText, { color: cliBadge.installed ? "#10B981" : "#FF716C" }]}>
                  {cliBadge.installed ? "✓ installed" : "✗ missing"}
                </Text>
              </View>
            )}
          </View>
        </CtrlRow>

        <CtrlRow label="CLI Binary Path">
          <TextInput
            style={[styles.input, styles.mono]}
            value={cliBinaryPath}
            onChangeText={setCliBinaryPath}
            placeholder="/opt/homebrew/bin/opencode (optional)"
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
          />
        </CtrlRow>

        <View>
          <View style={styles.rowHead}>
            <Text style={styles.label}>CLI Command</Text>
            <Pressable onPress={() => {
              const urls: Record<string, string> = {
                codex: "https://developers.openai.com/codex/cli/reference",
                opencode: "https://opencode.ai/docs/cli/",
                claude: "https://code.claude.com/docs/en/cli-reference",
                gemini: "https://geminicli.com/docs/reference/commands/",
                copilot: "https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference",
              };
              const url = urls[cliTool] || urls.codex;
              if (typeof window !== "undefined") window.open(url, "_blank");
            }}>
              <Text style={styles.docsLink}>{cliTool.toUpperCase()} DOCS ↗</Text>
            </Pressable>
          </View>
          <View style={styles.inputRow}>
            <TextInput
              style={[styles.input, styles.mono, { flex: 1 }]}
              value={cliCommand}
              onChangeText={setCliCommand}
              placeholder={'codex exec "$(cat {prompt_file})"'}
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
            />
            <Pressable onPress={() => {
              const urls: Record<string, string> = {
                codex: "https://developers.openai.com/codex/cli/reference",
                opencode: "https://opencode.ai/docs/cli/",
                claude: "https://code.claude.com/docs/en/cli-reference",
                gemini: "https://geminicli.com/docs/reference/commands/",
                copilot: "https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference",
              };
              const url = urls[cliTool] || urls.codex;
              if (typeof window !== "undefined") window.open(url, "_blank");
            }}>
              <Text style={styles.docsLink}>DOCS ↗</Text>
            </Pressable>
          </View>
          <Text style={styles.mini}>{"{prompt_file}"} is required</Text>
        </View>

        <CtrlRow label={t("agent.model")}>
          <TextInput
            style={styles.input}
            value={model}
            onChangeText={setModel}
            placeholder="optional — e.g. gemini-2.5-flash"
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
          />
        </CtrlRow>

        <CtrlRow label="Launchd Mode">
          <View style={styles.pillRow}>
            {LAUNCHD_MODES.map((m) => (
              <Pressable
                key={m}
                style={[styles.pill, launchdMode === m && styles.pillActive]}
                onPress={() => setLaunchdMode(m)}
              >
                <Text style={[styles.pillText, launchdMode === m && styles.pillTextActive]}>{m}</Text>
              </Pressable>
            ))}
          </View>
        </CtrlRow>

        {launchdMode !== "cron" && (
          <CtrlRow label="Interval (sec)">
            <TextInput
              style={[styles.input, styles.mono]}
              value={startInterval}
              onChangeText={setStartInterval}
              placeholder="60"
              placeholderTextColor="#4A5568"
              keyboardType="numeric"
            />
          </CtrlRow>
        )}

        {launchdMode === "cron" && (
          <CtrlRow label="Cron Expression">
            <TextInput
              style={[styles.input, styles.mono]}
              value={cronExpression}
              onChangeText={setCronExpression}
              placeholder="*/5 * * * *"
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
            />
          </CtrlRow>
        )}

        <CtrlRow label="Launchd Label Prefix">
          <TextInput
            style={[styles.input, styles.mono]}
            value={labelPrefix}
            onChangeText={setLabelPrefix}
            placeholder="com.agentctrl"
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
          />
        </CtrlRow>

        <CtrlRow label="Working Dir">
          <View style={styles.inputRow}>
            <TextInput
              style={[styles.input, styles.mono, { flex: 1 }]}
              value={workingDir}
              onChangeText={setWorkingDir}
              placeholder="."
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
            />
            <Pressable style={styles.browseBtn} onPress={handleBrowseWorkingDir}>
              <Text style={styles.browseBtnText}>BROWSE</Text>
            </Pressable>
          </View>
        </CtrlRow>

        {/* Git Integration */}
        {showGitSection && (
        <View style={styles.gitContainer}>
          <View style={styles.gitHeader}>
            <Text style={styles.gitHeaderIcon}>⎇</Text>
            <Text style={styles.gitHeaderText}>Git Repository Sync</Text>
          </View>
          <CtrlRow label="Git Repo URL">
            <TextInput
              style={[styles.input, styles.mono]}
              value={gitRepo}
              onChangeText={setGitRepo}
              placeholder="git@github.com:user/repo.git or HTTPS URL"
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
            />
          </CtrlRow>
          <View style={styles.twoCol}>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>Branch</Text>
              <TextInput
                style={styles.input}
                value={gitBranch}
                onChangeText={setGitBranch}
                placeholder="main"
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
              />
            </View>
            <View style={[styles.field, { flex: 2 }]}>
              <Text style={styles.label}>Workspace Folder</Text>
              <TextInput
                style={[styles.input, styles.mono]}
                value={gitTargetDir}
                onChangeText={setGitTargetDir}
                placeholder="e.g. /Users/username/Projects/my-project"
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
              />
            </View>
          </View>
          <View style={styles.gitActions}>
            <Pressable style={styles.btnGitSync} onPress={() => setGitSyncStatus("Syncing...")}>
              <Text style={styles.btnGitSyncText}>Clone / Sync Branch</Text>
            </Pressable>
            <Text style={styles.gitSyncStatus}>{gitSyncStatus}</Text>
          </View>
        </View>
        )}

        <Pressable style={styles.gitToggleBtn} onPress={() => setShowGitSection(!showGitSection)}>
          <Text style={styles.gitToggleBtnText}>
            {showGitSection ? "− HIDE GIT SYNC" : "+ GIT SYNC"}
          </Text>
        </Pressable>
      </ScrollView>

      {/* ─── COL 3: Task Source + Prompt + Skills ─── */}
      <ScrollView style={[styles.col3, !isDesktop && styles.colFull]} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
        <CtrlRow label="Task Source">
          <View style={styles.pillRow}>
            {TASK_SOURCES.map((ts) => (
              <Pressable
                key={ts}
                style={[styles.pill, taskSource === ts && styles.pillActive]}
                onPress={() => setTaskSource(ts)}
              >
                <Text style={[styles.pillText, taskSource === ts && styles.pillTextActive]}>{ts}</Text>
              </Pressable>
            ))}
          </View>
        </CtrlRow>

        {taskSource !== "none" && (
          <CtrlRow label="Task Source Folder">
            <View style={styles.inputRow}>
              <TextInput
                style={[styles.input, styles.mono, { flex: 1 }]}
                value={taskPath}
                onChangeText={setTaskPath}
                placeholder="./tasks"
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
              />
              <Pressable style={styles.browseBtn} onPress={handleBrowseTaskDir}>
                <Text style={styles.browseBtnText}>BROWSE</Text>
              </Pressable>
            </View>
          </CtrlRow>
        )}

        <CtrlRow label="Python Bin">
          <TextInput
            style={[styles.input, styles.mono]}
            value={pythonBin}
            onChangeText={setPythonBin}
            placeholder="/usr/bin/python3"
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
          />
        </CtrlRow>

        <CtrlRow label="Runner Path">
          <TextInput
            style={[styles.input, styles.mono]}
            value={runnerPath}
            onChangeText={setRunnerPath}
            placeholder="/abs/path/runner.py"
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
          />
        </CtrlRow>

        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Run Without Tasks</Text>
            <Text style={styles.mini}>Autonomous prompt-only cycle</Text>
          </View>
          <Pressable
            style={[styles.toggle, runWithoutTasks && styles.toggleOn]}
            onPress={() => setRunWithoutTasks((v) => !v)}
          >
            <View style={[styles.toggleKnob, runWithoutTasks && styles.toggleKnobOn]} />
          </Pressable>
        </View>

        {/* Prompt File path display */}
        <View style={styles.field}>
          <View style={styles.rowHead}>
            <Text style={styles.label}>Prompt File</Text>
          </View>
          <Text style={styles.promptPath}>-</Text>
        </View>

        {/* Agent Docs */}
        <View style={styles.field}>
          <View style={styles.rowHead}>
            <Text style={styles.label}>Agent Docs (AGENTS.md)</Text>
            <Pressable style={styles.editorBtn}>
              <Text style={styles.editorBtnText}>✏ EDITOR</Text>
            </Pressable>
          </View>
          <TextInput
            style={[styles.textarea, styles.mono]}
            value={agentDocs}
            onChangeText={setAgentDocs}
            placeholder="AGENTS.md content..."
            placeholderTextColor="#4A5568"
            multiline
            numberOfLines={4}
          />
        </View>

        {/* Prompt Instruction */}
        <View style={styles.field}>
          <View style={styles.rowHead}>
            <Text style={styles.label}>Prompt Instruction</Text>
            <Pressable style={styles.editorBtn}>
              <Text style={styles.editorBtnText}>✏ EDITOR</Text>
            </Pressable>
          </View>
          <TextInput
            style={[styles.textarea, styles.mono]}
            value={promptInstruction}
            onChangeText={setPromptInstruction}
            placeholder="Prompt summary..."
            placeholderTextColor="#4A5568"
            multiline
            numberOfLines={4}
          />
        </View>

        {/* Skills */}
        <View style={styles.field}>
          <View style={styles.rowHead}>
            <Text style={styles.label}>Skills</Text>
            <Pressable style={styles.editorBtn} onPress={loadSkills}>
              <Text style={styles.editorBtnText}>↺ REFRESH</Text>
            </Pressable>
          </View>
          <ScrollView
            style={styles.skillsList}
            contentContainerStyle={styles.skillsListContent}
            nestedScrollEnabled
          >
            {availableSkills.length === 0 && (
              <Text style={styles.skillsEmpty}>
                No skills found in .agents/skills folders.
              </Text>
            )}
            {availableSkills.map((skill) => {
              const active = selectedSkills.includes(skill.name);
              const isExpanded = expandedSkill === skill.name;
              return (
                <View key={skill.name}>
                  <Pressable
                    style={[styles.skillRow, active && styles.skillRowActive]}
                    onPress={() => setExpandedSkill(isExpanded ? null : skill.name)}
                  >
                    <Pressable
                      hitSlop={4}
                      onPress={() => toggleSkill(skill.name)}
                      style={[styles.skillCheck, active && styles.skillCheckActive]}
                    >
                      {active && <Text style={styles.skillCheckMark}>✓</Text>}
                    </Pressable>
                    <View style={{ flex: 1 }}>
                      <View style={styles.skillRowHeader}>
                        <Text style={[styles.skillName, active && styles.skillNameActive]}>{skill.name}</Text>
                        <Text style={styles.skillChevron}>{isExpanded ? "▾" : "▸"}</Text>
                      </View>
                      <Text style={styles.skillHint}>{skill.description || SKILL_HINTS[skill.name] || ""}</Text>
                    </View>
                  </Pressable>
                  {isExpanded && skill.content && (
                    <View style={styles.skillContent}>
                      <Text style={styles.skillContentText}>{skill.content}</Text>
                    </View>
                  )}
                </View>
              );
            })}
          </ScrollView>
          <Text style={styles.mini}>
            Discovered from $CWD/.agents/skills, $REPO_ROOT/.agents/skills, and ~/.agents/skills.
          </Text>
        </View>

        {/* Status Message */}
        {statusMsg && (
          <View style={[styles.statusBox, { borderColor: statusMsg.ok ? "rgba(16,185,129,0.3)" : "rgba(255,113,108,0.3)" }]}>
            <Text style={[styles.statusText, { color: statusMsg.ok ? "#10B981" : "#FF716C" }]}>
              {statusMsg.text}
            </Text>
          </View>
        )}

        {/* Action Buttons */}
        <View style={styles.formActions}>
          <Pressable style={styles.saveBtn} onPress={handleSave} disabled={saving}>
            {saving ? (
              <ActivityIndicator size="small" color="#080F18" />
            ) : (
              <Text style={styles.saveBtnText}>✓ SAVE</Text>
            )}
          </Pressable>
          {selectedId && (
            <>
              <Pressable style={styles.dupBtn} onPress={handleDuplicate}>
                <Text style={styles.dupBtnText}>⧉ DUPLICATE</Text>
              </Pressable>
              <Pressable style={styles.delBtn} onPress={handleDelete} disabled={saving}>
                <Text style={styles.delBtnText}>🗑 DELETE</Text>
              </Pressable>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

// ─── Small helper components ───

function CtrlRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

// ─── Styles ───

const styles = StyleSheet.create({
  ctrlGrid: {
    flexDirection: "row",
    gap: 0,
    width: "100%",
    flex: 1,
    minHeight: 520,
  },
  ctrlGridMobile: {
    flexDirection: "column",
    minHeight: 0,
  },

  // Col 1 — Agent List
  col1: {
    width: "22%",
    borderRightWidth: 1,
    borderRightColor: "rgba(255,255,255,0.05)",
    paddingRight: 10,
    paddingBottom: 4,
    paddingLeft: 12
  },
  colFull: {
    width: "100%",
    borderRightWidth: 0,
    marginBottom: 16,
  },
  colActions: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 10,
  },
  btnPrimary: {
    flex: 1,
    backgroundColor: "#81ECFF",
    borderRadius: 4,
    paddingVertical: 7,
    alignItems: "center",
  },
  btnPrimaryText: {
    color: "#080F18",
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
  },
  btnSecondary: {
    flex: 1.3,
    backgroundColor: "#17202C",
    borderWidth: 0.5,
    borderColor: "rgba(255,255,255,0.1)",
    borderRadius: 4,
    paddingVertical: 7,
    alignItems: "center",
  },
  btnSecondaryText: {
    color: "#A5ABB8",
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
  },
  emptyHint: {
    fontSize: 10,
    color: "#8899AA",
    textAlign: "center",
    marginTop: 16,
    fontFamily: "JetBrains Mono",
  },
  agentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.03)",
    backgroundColor: "#17202C",
    marginBottom: 5,
  },
  agentRowActive: {
    borderColor: "#81ECFF",
    backgroundColor: "rgba(129,236,255,0.06)",
  },
  agentEmoji: { fontSize: 14 },
  agentName: {
    fontSize: 11,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "JetBrains Mono",
  },
  agentSub: { fontSize: 9, color: "#8899AA" },
  dot: { width: 6, height: 6, borderRadius: 3 },

  // Col 2 — Basic + Advanced
  col2: {
    width: "100%",
    paddingHorizontal: 12,
    borderRightWidth: 1,
    borderRightColor: "rgba(255,255,255,0.05)",
  },

  // Col 3 — Task + Prompt + Skills
  col3: {
    width: "100%",
    paddingLeft: 12,
    paddingRight: 12
  },

  // Shared field
  field: {
    marginBottom: 12,
    gap: 4,
  },
  label: {
    fontSize: 10,
    color: "#8899AA",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
    marginBottom: 2,
  },
  input: {
    backgroundColor: "#080F18",
    borderRadius: 5,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.1)",
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 12,
    color: "#E8EEFC",
  },
  mono: {
    fontFamily: "JetBrains Mono",
    fontSize: 11,
  },
  textarea: {
    backgroundColor: "#080F18",
    borderRadius: 5,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.1)",
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 11,
    color: "#E8EEFC",
    minHeight: 80,
    // @ts-ignore
    textAlignVertical: "top",
  },
  mini: {
    fontSize: 9,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
    marginTop: 4,
  },
  rowHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  docsLink: {
    fontSize: 9,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
  },
  editorBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 3,
    borderWidth: 0.5,
    borderColor: "rgba(129,236,255,0.2)",
  },
  editorBtnText: {
    fontSize: 9,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
  },
  promptPath: {
    fontSize: 10,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
    marginBottom: 4,
  },

  // Pills
  pillRow: {
    flexDirection: "row",
    gap: 5,
    flexWrap: "wrap",
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 5,
    borderWidth: 0.5,
    borderColor: "rgba(129,236,255,0.1)",
    backgroundColor: "#080F18",
  },
  pillActive: {
    borderColor: "#81ECFF",
    backgroundColor: "rgba(129,236,255,0.08)",
  },
  pillText: {
    fontSize: 10,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
  },
  pillTextActive: {
    color: "#81ECFF",
    fontWeight: "700",
  },
  rowWithBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  cliBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  cliBadgeText: {
    fontSize: 9,
    fontFamily: "JetBrains Mono",
  },
  twoCol: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 8,
  },

  // Git Integration container
  gitContainer: {
    marginTop: 14,
    padding: 12,
    borderWidth: 1,
    borderStyle: "dashed" as any,
    borderColor: "rgba(129,236,255,0.2)",
    borderRadius: 6,
    backgroundColor: "rgba(23,32,44,0.3)",
    gap: 0,
  },
  gitHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 10,
  },
  gitHeaderIcon: {
    fontSize: 11,
    color: "#81ECFF",
  },
  gitHeaderText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#81ECFF",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    fontFamily: "JetBrains Mono",
  },
  gitActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 8,
  },
  btnGitSync: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.4)",
  },
  btnGitSyncText: {
    fontSize: 10,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
  },
  gitSyncStatus: {
    fontSize: 10,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
  },
  gitToggleBtn: {
    marginTop: 8,
    paddingVertical: 4,
  },
  gitToggleBtnText: {
    fontSize: 9,
    fontWeight: "700",
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
    letterSpacing: 0.8,
  },

  // Run Without Tasks toggle
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
    paddingVertical: 4,
  },
  toggle: {
    width: 36,
    height: 20,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.1)",
    justifyContent: "center",
    paddingHorizontal: 2,
  },
  toggleOn: { backgroundColor: "rgba(129,236,255,0.3)" },
  toggleKnob: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#8899AA",
  },
  toggleKnobOn: {
    backgroundColor: "#81ECFF",
    alignSelf: "flex-end",
  },

  // Skills list
  skillsList: {
    maxHeight: 260,
    backgroundColor: "#080F18",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    borderRadius: 4,
    paddingHorizontal: 8,
  },
  skillsListContent: {
    paddingVertical: 8,
    gap: 4,
  },
  skillsEmpty: {
    fontSize: 10,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
    textAlign: "center",
    paddingVertical: 8,
  },
  skillRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 6,
    borderRadius: 4,
  },
  skillRowActive: {
    backgroundColor: "rgba(129,236,255,0.04)",
  },
  skillRowHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  skillChevron: {
    fontSize: 8,
    color: "#4A5568",
    marginLeft: 4,
  },
  skillContent: {
    padding: 10,
    backgroundColor: "rgba(0,0,0,0.25)",
    borderRadius: 4,
    marginTop: 2,
    marginBottom: 4,
    borderWidth: 0.5,
    borderColor: "rgba(129,236,255,0.08)",
  },
  skillContentText: {
    fontSize: 9,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
    lineHeight: 14,
  },
  skillCheck: {
    width: 14,
    height: 14,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.2)",
    marginTop: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  skillCheckActive: {
    backgroundColor: "#81ECFF",
    borderColor: "#81ECFF",
  },
  skillCheckMark: {
    fontSize: 9,
    color: "#080F18",
    fontWeight: "700",
  },
  skillName: {
    fontSize: 10,
    color: "#C8D0DC",
    fontFamily: "JetBrains Mono",
    fontWeight: "600",
  },
  skillNameActive: {
    color: "#81ECFF",
  },
  skillHint: {
    fontSize: 9,
    color: "#8899AA",
    marginTop: 1,
  },

  // Status
  statusBox: {
    padding: 8,
    borderRadius: 4,
    borderWidth: 0.5,
    marginBottom: 10,
    backgroundColor: "rgba(0,0,0,0.2)",
  },
  statusText: {
    fontSize: 10,
    fontFamily: "JetBrains Mono",
  },

  // Form actions
  formActions: {
    flexDirection: "row",
    gap: 6,
    marginTop: 12,
  },
  saveBtn: {
    flex: 1.5,
    backgroundColor: "#81ECFF",
    borderRadius: 4,
    paddingVertical: 10,
    alignItems: "center",
  },
  saveBtnText: {
    color: "#080F18",
    fontSize: 11,
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
  },
  dupBtn: {
    flex: 1.2,
    backgroundColor: "#17202C",
    borderWidth: 0.5,
    borderColor: "rgba(255,255,255,0.1)",
    borderRadius: 4,
    paddingVertical: 10,
    alignItems: "center",
  },
  dupBtnText: {
    color: "#A5ABB8",
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
  },
  delBtn: {
    flex: 1,
    backgroundColor: "rgba(255,113,108,0.08)",
    borderWidth: 0.5,
    borderColor: "rgba(255,113,108,0.2)",
    borderRadius: 4,
    paddingVertical: 10,
    alignItems: "center",
  },
  delBtnText: {
    color: "#FF716C",
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  browseBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 3,
    backgroundColor: "rgba(129,236,255,0.08)",
    borderWidth: 0.5,
    borderColor: "rgba(129,236,255,0.2)",
  },
  browseBtnText: {
    fontSize: 9,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
    fontWeight: "600",
  },
});
