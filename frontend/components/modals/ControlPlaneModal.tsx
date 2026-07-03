import { useState, useEffect } from "react";
import { View, Text, TextInput, StyleSheet, Pressable, ScrollView, ActivityIndicator, Image } from "react-native";
import { createAgent, deleteAgent, getAgents, getAgentStates } from "@/services/api";
import { useAgentStore } from "@/stores/agentStore";

interface ControlPlaneModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

const PROVIDERS = ["cli", "opencode", "codex", "noop"] as const;
const TASK_SOURCES = ["local", "none"] as const;

export default function ControlPlaneModal({ onClose }: ControlPlaneModalProps) {
  const { agents, agentStates, setAgents, setAgentStates } = useAgentStore();

  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Form states
  const [agentId, setAgentId] = useState("");
  const [role, setRole] = useState("");
  const [emoji, setEmoji] = useState("🤖");
  const [color, setColor] = useState("#81ECFF");
  const [provider, setProvider] = useState<string>("cli");
  const [model, setModel] = useState("gemini-2.5-flash");
  const [workingDir, setWorkingDir] = useState(".");
  const [taskSource, setTaskSource] = useState<string>("local");
  const [taskPath, setTaskPath] = useState("data/tasks");

  // Advanced configurations
  const [cliBinaryPath, setCliBinaryPath] = useState("");
  const [cliTool, setCliTool] = useState("opencode");
  const [cliCommand, setCliCommand] = useState("");
  const [pythonBin, setPythonBin] = useState("/usr/bin/python3");
  const [runnerPath, setRunnerPath] = useState("runner.py");
  const [launchdMode, setLaunchdMode] = useState("daemon");
  const [cronExpression, setCronExpression] = useState("");
  const [runWithoutTasks, setRunWithoutTasks] = useState(false);

  // Git repo sync fields
  const [gitRepo, setGitRepo] = useState("");
  const [gitBranch, setGitBranch] = useState("main");
  const [gitTargetDir, setGitTargetDir] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchLatestAgents = async () => {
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
  };

  // Set form to blank for creation
  const handleNewForm = () => {
    setSelectedId(null);
    setAgentId("");
    setRole("");
    setEmoji("🤖");
    setColor("#81ECFF");
    setProvider("cli");
    setModel("gemini-2.5-flash");
    setWorkingDir(".");
    setTaskSource("local");
    setTaskPath("data/tasks");
    setCliBinaryPath("");
    setCliTool("opencode");
    setCliCommand("");
    setPythonBin("/usr/bin/python3");
    setRunnerPath("runner.py");
    setLaunchdMode("daemon");
    setCronExpression("");
    setRunWithoutTasks(false);
    setGitRepo("");
    setGitBranch("main");
    setGitTargetDir("");
    setError(null);
  };

  // Populate form with agent settings
  const handleSelectAgent = (id: string) => {
    const agent = agents.find((a) => a.id === id);
    if (!agent) return;
    setSelectedId(id);
    setAgentId(agent.id);
    setRole(agent.role || "");
    setEmoji(agent.emoji || "🤖");
    setColor(agent.color || "#81ECFF");
    setProvider(agent.provider || "cli");
    setModel(agent.model || "");
    setWorkingDir(agent.runtime?.working_dir || ".");
    setRunWithoutTasks(agent.runtime?.run_without_tasks || false);
    setPythonBin(agent.runtime?.python_bin || "/usr/bin/python3");
    setRunnerPath(agent.runtime?.runner_path || "runner.py");
    setTaskSource(agent.task_source?.type || "local");
    setTaskPath(
      agent.task_source?.type === "local"
        ? agent.task_source?.path || ""
        : agent.task_source?.type === "github"
        ? agent.task_source?.repo || ""
        : agent.task_source?.team || ""
    );
    setCliBinaryPath(agent.cli_binary_path || "");
    setCliTool(agent.cli_tool || "opencode");
    setCliCommand(agent.cli_command || "");
    setLaunchdMode(agent.launchd?.mode || "daemon");
    setCronExpression(agent.launchd?.cron_expression || "");
    setGitRepo(agent.git_config?.repo || "");
    setGitBranch(agent.git_config?.branch || "main");
    setGitTargetDir(agent.git_config?.target_dir || "");
    setError(null);
  };

  const handleSave = async () => {
    if (!agentId.trim() || !role.trim()) {
      setError("Agent ID and Role are required");
      return;
    }
    setSaving(true);
    setError(null);

    const payload = {
      id: agentId.trim(),
      role: role.trim(),
      emoji: emoji.trim(),
      color: color.trim(),
      provider: provider,
      model: model.trim(),
      enabled: true,
      cli_binary_path: cliBinaryPath.trim() || undefined,
      cli_tool: cliTool.trim() || undefined,
      cli_command: cliCommand.trim() || undefined,
      runtime: {
        working_dir: workingDir.trim() || ".",
        run_without_tasks: runWithoutTasks,
        python_bin: pythonBin.trim() || "/usr/bin/python3",
        runner_path: runnerPath.trim() || "runner.py",
      },
      task_source: {
        type: taskSource,
        path: taskSource === "local" ? taskPath.trim() : undefined,
      },
      git_config: {
        repo: gitRepo.trim(),
        branch: gitBranch.trim() || "main",
        target_dir: gitTargetDir.trim(),
      },
      launchd: {
        mode: launchdMode,
        label_prefix: "com.agentctrl",
        keep_alive: true,
        cron_expression: cronExpression.trim() || undefined,
      },
    };

    try {
      const res = await createAgent(payload);
      if ((res as any)?.error) {
        throw new Error((res as any).error);
      }
      await fetchLatestAgents();
      setSelectedId(agentId);
      setError("Agent configurations saved successfully.");
    } catch (err: any) {
      setError(err?.message || "Failed to save agent settings");
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = () => {
    setSelectedId(null);
    setAgentId(`${agentId}-copy`);
    setError("Duplicating. Review ID and click SAVE to commit.");
  };

  const handleDelete = async () => {
    if (!selectedId) return;
    setSaving(true);
    setError(null);
    try {
      const res = await deleteAgent(selectedId);
      if ((res as any)?.error) {
        throw new Error((res as any).error);
      }
      await fetchLatestAgents();
      handleNewForm();
    } catch (err: any) {
      setError(err?.message || "Failed to delete agent node");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View className="ctrl-grid" style={styles.modalGrid}>
      {/* Left Column: Agents List */}
      <View className="ctrl-col" style={styles.listCol}>
        <View className="ctrl-actions" style={styles.listActions}>
          <Pressable className="btn btn-primary" style={styles.listBtn} onPress={handleNewForm}>
            <Text style={styles.listBtnText}>✚ NEW</Text>
          </Pressable>
          <Pressable className="btn btn-secondary" style={styles.listBtnSecondary} onPress={fetchLatestAgents}>
            <Text style={styles.listBtnTextSecondary}>⟳ REFRESH</Text>
          </Pressable>
        </View>
        <ScrollView style={styles.agentsScroll} showsVerticalScrollIndicator={false}>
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
                  <Text style={styles.agentName}>{a.id}</Text>
                  <Text style={styles.agentSub}>{a.role || "Agent"}</Text>
                </View>
                <View style={[styles.activeDot, { backgroundColor: active ? "#10B981" : "#FF716C" }]} />
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Right Column: Editor Form */}
      <View className="ctrl-col" style={styles.formCol}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
          {error ? <Text style={styles.statusMsg}>{error}</Text> : null}

          <View className="ctrl-row" style={styles.row}>
            <Text className="ctrl-label" style={styles.label}>ID</Text>
            <TextInput
              className="ctrl-input"
              style={[styles.input, styles.monoInput]}
              value={agentId}
              onChangeText={setAgentId}
              placeholder="e.g. dev-agent"
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!selectedId}
            />
          </View>

          <View className="ctrl-row" style={styles.row}>
            <Text className="ctrl-label" style={styles.label}>Role</Text>
            <TextInput
              className="ctrl-input"
              style={styles.input}
              value={role}
              onChangeText={setRole}
              placeholder="e.g. Developer Agent"
              placeholderTextColor="#4A5568"
            />
          </View>

          <View style={{ flexDirection: "row", gap: 10 }}>
            <View className="ctrl-row" style={[styles.row, { flex: 1 }]}>
              <Text className="ctrl-label" style={styles.label}>Emoji</Text>
              <TextInput
                className="ctrl-input"
                style={styles.input}
                value={emoji}
                onChangeText={setEmoji}
                placeholder="🤖"
                placeholderTextColor="#4A5568"
              />
            </View>
            <View className="ctrl-row" style={[styles.row, { flex: 2 }]}>
              <Text className="ctrl-label" style={styles.label}>Color Glow</Text>
              <TextInput
                className="ctrl-input"
                style={styles.input}
                value={color}
                onChangeText={setColor}
                placeholder="#81ECFF"
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
              />
            </View>
          </View>

          <View className="ctrl-row" style={styles.row}>
            <Text className="ctrl-label" style={styles.label}>Provider</Text>
            <View style={styles.pickerRow}>
              {PROVIDERS.map((p) => (
                <Pressable
                  key={p}
                  style={[styles.pickerOption, provider === p && styles.pickerOptionActive]}
                  onPress={() => setProvider(p)}
                >
                  <Text style={[styles.pickerText, provider === p && styles.pickerTextActive]}>{p}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View className="ctrl-row" style={styles.row}>
            <Text className="ctrl-label" style={styles.label}>Model</Text>
            <TextInput
              className="ctrl-input"
              style={styles.input}
              value={model}
              onChangeText={setModel}
              placeholder="e.g. gemini-2.5-flash"
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
            />
          </View>

          <View className="ctrl-row" style={styles.row}>
            <Text className="ctrl-label" style={styles.label}>Working Directory</Text>
            <TextInput
              className="ctrl-input"
              style={[styles.input, styles.monoInput]}
              value={workingDir}
              onChangeText={setWorkingDir}
              placeholder="."
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
            />
          </View>

          {/* Advanced Configurations */}
          <Text style={styles.sectionHeading}>ADVANCED CONFIGURATIONS</Text>

          <View className="ctrl-row" style={styles.row}>
            <Text className="ctrl-label" style={styles.label}>CLI Binary Path</Text>
            <TextInput
              className="ctrl-input"
              style={[styles.input, styles.monoInput]}
              value={cliBinaryPath}
              onChangeText={setCliBinaryPath}
              placeholder="/opt/homebrew/bin/opencode"
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
            />
          </View>

          <View className="ctrl-row" style={styles.row}>
            <Text className="ctrl-label" style={styles.label}>CLI Tool Type</Text>
            <View style={styles.pickerRow}>
              {["opencode", "codex", "claude", "gemini", "copilot"].map((tool) => (
                <Pressable
                  key={tool}
                  style={[styles.pickerOption, cliTool === tool && styles.pickerOptionActive]}
                  onPress={() => setCliTool(tool)}
                >
                  <Text style={[styles.pickerText, cliTool === tool && styles.pickerTextActive]}>{tool}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View className="ctrl-row" style={styles.row}>
            <Text className="ctrl-label" style={styles.label}>CLI Command Template</Text>
            <TextInput
              className="ctrl-input"
              style={[styles.input, styles.monoInput]}
              value={cliCommand}
              onChangeText={setCliCommand}
              placeholder='codex exec "$(cat {prompt_file})"'
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
            />
          </View>

          <View className="ctrl-row" style={styles.row}>
            <Text className="ctrl-label" style={styles.label}>Launchd Mode</Text>
            <View style={styles.pickerRow}>
              {["daemon", "job", "cron"].map((mode) => (
                <Pressable
                  key={mode}
                  style={[styles.pickerOption, launchdMode === mode && styles.pickerOptionActive]}
                  onPress={() => setLaunchdMode(mode)}
                >
                  <Text style={[styles.pickerText, launchdMode === mode && styles.pickerTextActive]}>{mode}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          {launchdMode === "cron" ? (
            <View className="ctrl-row" style={styles.row}>
              <Text className="ctrl-label" style={styles.label}>Cron Expression</Text>
              <TextInput
                className="ctrl-input"
                style={[styles.input, styles.monoInput]}
                value={cronExpression}
                onChangeText={setCronExpression}
                placeholder="*/5 * * * *"
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
              />
            </View>
          ) : null}

          {/* Git sync config */}
          <Text style={styles.sectionHeading}>GIT REPOSITORY SYNC</Text>

          <View className="ctrl-row" style={styles.row}>
            <Text className="ctrl-label" style={styles.label}>Git Repo URL</Text>
            <TextInput
              className="ctrl-input"
              style={[styles.input, styles.monoInput]}
              value={gitRepo}
              onChangeText={setGitRepo}
              placeholder="git@github.com:username/repo.git"
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
            />
          </View>

          <View style={{ flexDirection: "row", gap: 10 }}>
            <View className="ctrl-row" style={[styles.row, { flex: 1 }]}>
              <Text className="ctrl-label" style={styles.label}>Branch</Text>
              <TextInput
                className="ctrl-input"
                style={styles.input}
                value={gitBranch}
                onChangeText={setGitBranch}
                placeholder="main"
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
              />
            </View>
            <View className="ctrl-row" style={[styles.row, { flex: 2 }]}>
              <Text className="ctrl-label" style={styles.label}>Target Folder</Text>
              <TextInput
                className="ctrl-input"
                style={[styles.input, styles.monoInput]}
                value={gitTargetDir}
                onChangeText={setGitTargetDir}
                placeholder="e.g. /Projects/dev"
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
              />
            </View>
          </View>

          <Text style={styles.sectionHeading}>TASKS & RUNNER</Text>

          <View className="ctrl-row" style={styles.row}>
            <Text className="ctrl-label" style={styles.label}>Task Source Type</Text>
            <View style={styles.pickerRow}>
              {TASK_SOURCES.map((ts) => (
                <Pressable
                  key={ts}
                  style={[styles.pickerOption, taskSource === ts && styles.pickerOptionActive]}
                  onPress={() => setTaskSource(ts)}
                >
                  <Text style={[styles.pickerText, taskSource === ts && styles.pickerTextActive]}>{ts.toUpperCase()}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          {taskSource !== "none" && (
            <View className="ctrl-row" style={styles.row}>
              <Text className="ctrl-label" style={styles.label}>Task Folder Path</Text>
              <TextInput
                className="ctrl-input"
                style={[styles.input, styles.monoInput]}
                value={taskPath}
                onChangeText={setTaskPath}
                placeholder="data/tasks"
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
              />
            </View>
          )}

          <View className="ctrl-row" style={styles.row}>
            <Text className="ctrl-label" style={styles.label}>Python Bin</Text>
            <TextInput
              className="ctrl-input"
              style={[styles.input, styles.monoInput]}
              value={pythonBin}
              onChangeText={setPythonBin}
              placeholder="/usr/bin/python3"
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
            />
          </View>

          <View className="ctrl-row" style={styles.row}>
            <Text className="ctrl-label" style={styles.label}>Runner Path</Text>
            <TextInput
              className="ctrl-input"
              style={[styles.input, styles.monoInput]}
              value={runnerPath}
              onChangeText={setRunnerPath}
              placeholder="runner.py"
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
            />
          </View>

          <View className="ctrl-row" style={[styles.row, { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }]}>
            <View>
              <Text className="ctrl-label" style={styles.label}>Run Without Tasks</Text>
              <Text style={styles.hint}>Allow loop execution with empty queues</Text>
            </View>
            <Pressable
              style={[styles.toggle, runWithoutTasks && styles.toggleOn]}
              onPress={() => setRunWithoutTasks((v) => !v)}
            >
              <View style={[styles.toggleKnob, runWithoutTasks && styles.toggleKnobOn]} />
            </Pressable>
          </View>

          {/* Action Row */}
          <View className="ctrl-actions" style={styles.formActions}>
            <Pressable className="btn btn-primary" style={styles.saveBtn} onPress={handleSave} disabled={saving}>
              {saving ? <ActivityIndicator size="small" color="#080F18" /> : <Text style={styles.saveBtnText}>✓ SAVE</Text>}
            </Pressable>
            {selectedId && (
              <>
                <Pressable className="btn btn-secondary" style={styles.actionBtn} onPress={handleDuplicate}>
                  <Text style={styles.actionBtnText}>DUPLICATE</Text>
                </Pressable>
                <Pressable className="btn btn-secondary" style={styles.deleteBtn} onPress={handleDelete}>
                  <Text style={styles.deleteBtnText}>🗑 DELETE</Text>
                </Pressable>
              </>
            )}
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  modalGrid: {
    flexDirection: "row",
    gap: 16,
    maxHeight: 580,
    width: "100%",
  },
  listCol: {
    width: "30%",
    borderRightWidth: 1,
    borderRightColor: "rgba(255, 255, 255, 0.05)",
    paddingRight: 12,
  },
  listActions: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 10,
  },
  listBtn: {
    flex: 1,
    backgroundColor: "#81ECFF",
    borderRadius: 4,
    paddingVertical: 6,
    alignItems: "center",
  },
  listBtnText: {
    color: "#080F18",
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "monospace",
  },
  listBtnSecondary: {
    flex: 1.2,
    backgroundColor: "#1D2634",
    borderWidth: 0.5,
    borderColor: "rgba(255, 255, 255, 0.1)",
    borderRadius: 4,
    paddingVertical: 6,
    alignItems: "center",
  },
  listBtnTextSecondary: {
    color: "#A5ABB8",
    fontSize: 9,
    fontWeight: "700",
    fontFamily: "monospace",
  },
  agentsScroll: {
    flex: 1,
  },
  agentRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.03)",
    backgroundColor: "#17202C",
    marginBottom: 6,
    gap: 8,
  },
  agentRowActive: {
    borderColor: "#81ECFF",
    backgroundColor: "rgba(129, 236, 255, 0.06)",
  },
  agentEmoji: {
    fontSize: 14,
  },
  agentName: {
    fontSize: 11,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "monospace",
  },
  agentSub: {
    fontSize: 9,
    color: "#8899AA",
  },
  activeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  formCol: {
    flex: 1,
    paddingLeft: 4,
  },
  row: {
    marginBottom: 12,
    gap: 4,
  },
  label: {
    fontSize: 10,
    color: "#8899AA",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    fontWeight: "700",
    fontFamily: "monospace",
  },
  input: {
    backgroundColor: "#080F18",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.1)",
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    color: "#E8EEFC",
  },
  monoInput: {
    fontFamily: "monospace",
    fontSize: 11,
  },
  pickerRow: {
    flexDirection: "row",
    gap: 6,
  },
  pickerOption: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 0.5,
    borderColor: "rgba(129, 236, 255, 0.1)",
    backgroundColor: "#080F18",
    alignItems: "center",
  },
  pickerOptionActive: {
    borderColor: "#81ECFF",
    backgroundColor: "rgba(129, 236, 255, 0.08)",
  },
  pickerText: {
    fontSize: 10,
    color: "#8899AA",
    fontWeight: "500",
    fontFamily: "monospace",
  },
  pickerTextActive: {
    color: "#81ECFF",
    fontWeight: "700",
  },
  sectionHeading: {
    fontSize: 9,
    fontWeight: "700",
    color: "#81ECFF",
    letterSpacing: 1.5,
    marginTop: 18,
    marginBottom: 8,
    fontFamily: "monospace",
    borderBottomWidth: 0.5,
    borderBottomColor: "rgba(129, 236, 255, 0.15)",
    paddingBottom: 2,
  },
  toggle: {
    width: 36,
    height: 20,
    borderRadius: 10,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    justifyContent: "center",
    paddingHorizontal: 2,
  },
  toggleOn: {
    backgroundColor: "rgba(129, 236, 255, 0.3)",
  },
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
  hint: {
    fontSize: 9,
    color: "#8899AA",
    marginTop: 1,
  },
  statusMsg: {
    color: "#81ECFF",
    fontSize: 11,
    fontFamily: "monospace",
    backgroundColor: "rgba(129, 236, 255, 0.06)",
    padding: 8,
    borderRadius: 4,
    borderWidth: 0.5,
    borderColor: "rgba(129, 236, 255, 0.15)",
    marginBottom: 12,
  },
  formActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 16,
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
    fontFamily: "monospace",
  },
  actionBtn: {
    flex: 1.2,
    backgroundColor: "#1D2634",
    borderWidth: 0.5,
    borderColor: "rgba(255, 255, 255, 0.1)",
    borderRadius: 4,
    paddingVertical: 10,
    alignItems: "center",
  },
  actionBtnText: {
    color: "#A5ABB8",
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "monospace",
  },
  deleteBtn: {
    flex: 1,
    backgroundColor: "rgba(255, 113, 108, 0.08)",
    borderWidth: 0.5,
    borderColor: "rgba(255, 113, 108, 0.2)",
    borderRadius: 4,
    paddingVertical: 10,
    alignItems: "center",
  },
  deleteBtnText: {
    color: "#FF716C",
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "monospace",
  },
});
