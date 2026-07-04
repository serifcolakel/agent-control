import { useState } from "react";
import { View, Text, TextInput, StyleSheet, Pressable, ScrollView, ActivityIndicator } from "react-native";
import { createAgent, getAgents } from "@/services/api";
import { useAgentStore } from "@/stores/agentStore";
import { Color, FontFamily, Spacing } from "@/constants/theme";
import { font } from "@/constants/typography";

interface CreateAgentModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

const PROVIDERS = ["cli", "opencode", "codex"] as const;
const TASK_SOURCES = ["linear", "github", "local", "none"] as const;

export default function CreateAgentModal({ onClose }: CreateAgentModalProps) {
  const setAgents = useAgentStore((s) => s.setAgents);

  const [agentId, setAgentId] = useState("");
  const [role, setRole] = useState("");
  const [emoji, setEmoji] = useState("🤖");
  const [color, setColor] = useState<string>(Color.accent);
  const [provider, setProvider] = useState<string>("cli");
  const [model, setModel] = useState("gemini-2.5-flash");
  const [workingDir, setWorkingDir] = useState(".");
  const [taskSource, setTaskSource] = useState<string>("local");
  const [taskPath, setTaskPath] = useState("data/tasks");

  // Advanced configurations
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [cliBinaryPath, setCliBinaryPath] = useState("");
  const [cliTool, setCliTool] = useState("opencode");
  const [cliCommand, setCliCommand] = useState("");
  const [pythonBin, setPythonBin] = useState("/usr/bin/python3");
  const [runnerPath, setRunnerPath] = useState("runner.py");
  const [launchdMode, setLaunchdMode] = useState("daemon");
  const [cronExpression, setCronExpression] = useState("");
  const [runWithoutTasks, setRunWithoutTasks] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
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
        repo: taskSource === "github" ? taskPath.trim() : undefined,
        team: taskSource === "linear" ? taskPath.trim() : undefined,
      },
      git_config: {
        repo: "",
        branch: "main",
        target_dir: "",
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
      const updated = await getAgents();
      setAgents(updated);
      onClose();
    } catch (err: any) {
      setError(err?.message || "Failed to create agent");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 520 }}>
      <View style={styles.form}>
        <View style={styles.field}>
          <Text style={styles.label}>Agent ID</Text>
          <TextInput
            style={[styles.input, styles.monoInput]}
            value={agentId}
            onChangeText={setAgentId}
            placeholder="e.g. dev-agent"
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Role</Text>
          <TextInput
            style={styles.input}
            value={role}
            onChangeText={setRole}
            placeholder="e.g. Developer Agent"
            placeholderTextColor="#4A5568"
          />
        </View>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={[styles.field, { flex: 1 }]}>
            <Text style={styles.label}>Emoji</Text>
            <TextInput
              style={styles.input}
              value={emoji}
              onChangeText={setEmoji}
              placeholder="🤖"
              placeholderTextColor="#4A5568"
            />
          </View>
          <View style={[styles.field, { flex: 2 }]}>
            <Text style={styles.label}>Color Glow (Hex)</Text>
            <TextInput
              style={styles.input}
              value={color}
              onChangeText={setColor}
              placeholder={Color.accent}
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
            />
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Provider</Text>
          <View style={styles.pickerRow}>
            {PROVIDERS.map((p) => (
              <Pressable
                key={p}
                style={[
                  styles.pickerOption,
                  provider === p && styles.pickerOptionActive,
                ]}
                onPress={() => setProvider(p)}
              >
                <Text
                  style={[
                    styles.pickerText,
                    provider === p && styles.pickerTextActive,
                  ]}
                >
                  {p}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Model</Text>
          <TextInput
            style={styles.input}
            value={model}
            onChangeText={setModel}
            placeholder="e.g. gemini-2.5-flash"
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Working Directory</Text>
          <TextInput
            style={[styles.input, styles.monoInput]}
            value={workingDir}
            onChangeText={setWorkingDir}
            placeholder="."
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Task Source Type</Text>
          <View style={styles.pickerRow}>
            {TASK_SOURCES.map((ts) => (
              <Pressable
                key={ts}
                style={[
                  styles.pickerOption,
                  taskSource === ts && styles.pickerOptionActive,
                ]}
                onPress={() => setTaskSource(ts)}
              >
                <Text
                  style={[
                    styles.pickerText,
                    taskSource === ts && styles.pickerTextActive,
                  ]}
                >
                  {ts.toUpperCase()}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {taskSource !== "none" && (
          <View style={styles.field}>
            <Text style={styles.label}>
              {taskSource === "local"
                ? "Task Folder Path"
                : taskSource === "github"
                  ? "Repository (owner/repo)"
                  : "Linear Team Identifier"}
            </Text>
            <TextInput
              style={[styles.input, styles.monoInput]}
              value={taskPath}
              onChangeText={setTaskPath}
              placeholder="e.g. data/tasks"
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
        )}

        {/* Collapsible Advanced section */}
        <Pressable
          style={styles.advancedToggle}
          onPress={() => setShowAdvanced((v) => !v)}
        >
          <Text style={styles.advancedToggleText}>
            {showAdvanced ? "▼ Hide Advanced Settings" : "▶ Show Advanced Settings"}
          </Text>
        </Pressable>

        {showAdvanced && (
          <View style={styles.advancedBlock}>
            <View style={styles.field}>
              <Text style={styles.label}>CLI Binary Path</Text>
              <TextInput
                style={[styles.input, styles.monoInput]}
                value={cliBinaryPath}
                onChangeText={setCliBinaryPath}
                placeholder="e.g. /usr/local/bin/opencode"
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>CLI Tool Type</Text>
              <View style={styles.pickerRow}>
                {["opencode", "codex", "custom"].map((tool) => (
                  <Pressable
                    key={tool}
                    style={[
                      styles.pickerOption,
                      cliTool === tool && styles.pickerOptionActive,
                    ]}
                    onPress={() => setCliTool(tool)}
                  >
                    <Text
                      style={[
                        styles.pickerText,
                        cliTool === tool && styles.pickerTextActive,
                      ]}
                    >
                      {tool}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>CLI Command Template</Text>
              <TextInput
                style={[styles.input, styles.monoInput]}
                value={cliCommand}
                onChangeText={setCliCommand}
                placeholder='cat "{prompt_file}" | ...'
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Python Binary Path</Text>
              <TextInput
                style={[styles.input, styles.monoInput]}
                value={pythonBin}
                onChangeText={setPythonBin}
                placeholder="/usr/bin/python3"
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Runner Script Path</Text>
              <TextInput
                style={[styles.input, styles.monoInput]}
                value={runnerPath}
                onChangeText={setRunnerPath}
                placeholder="runner.py"
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Launchd Exec Mode</Text>
              <View style={styles.pickerRow}>
                {["daemon", "agent"].map((mode) => (
                  <Pressable
                    key={mode}
                    style={[
                      styles.pickerOption,
                      launchdMode === mode && styles.pickerOptionActive,
                    ]}
                    onPress={() => setLaunchdMode(mode)}
                  >
                    <Text
                      style={[
                        styles.pickerText,
                        launchdMode === mode && styles.pickerTextActive,
                      ]}
                    >
                      {mode}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Cron Expression (launchd)</Text>
              <TextInput
                style={[styles.input, styles.monoInput]}
                value={cronExpression}
                onChangeText={setCronExpression}
                placeholder="e.g. */5 * * * *"
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
              />
            </View>

            <View style={styles.toggleRow}>
              <View>
                <Text style={styles.label}>Run Without Tasks</Text>
                <Text style={styles.hint}>Allow loop cycle execution with empty queues</Text>
              </View>
              <Pressable
                style={[styles.toggle, runWithoutTasks && styles.toggleOn]}
                onPress={() => setRunWithoutTasks((v) => !v)}
              >
                <View style={[styles.toggleKnob, runWithoutTasks && styles.toggleKnobOn]} />
              </Pressable>
            </View>
          </View>
        )}

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <Pressable
          style={({ pressed }) => [
            styles.submitBtn,
            pressed && { opacity: 0.85 },
            saving && { opacity: 0.8 },
          ]}
          onPress={handleCreate}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color={Color.bg} />
          ) : (
            <Text style={styles.submitText}>Create Agent</Text>
          )}
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: 14,
    paddingBottom: 20,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: font.mini,
    color: Color.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    fontWeight: "600",
  },
  input: {
    backgroundColor: Color.bg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.1)",
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: font.md,
    color: Color.text,
  },
  monoInput: {
    fontFamily: FontFamily.mono,
    fontSize: font.base,
  },
  pickerRow: {
    flexDirection: "row",
    gap: 8,
  },
  pickerOption: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.1)",
    backgroundColor: Color.bg,
    alignItems: "center",
  },
  pickerOptionActive: {
    borderColor: Color.accent,
    backgroundColor: "rgba(129, 236, 255, 0.08)",
  },
  pickerText: {
    fontSize: font.sm,
    color: Color.textSecondary,
    fontWeight: "500",
  },
  pickerTextActive: {
    color: Color.accent,
    fontWeight: "600",
  },
  advancedToggle: {
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "rgba(129, 236, 255, 0.04)",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.1)",
    marginTop: 8,
  },
  advancedToggleText: {
    fontSize: font.sm,
    fontWeight: "600",
    color: Color.accent,
    fontFamily: FontFamily.mono,
  },
  advancedBlock: {
    gap: 14,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.04)",
    paddingTop: 12,
  },
  toggleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: Color.bg,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.04)",
  },
  hint: {
    fontSize: font.xs,
    color: Color.textSecondary,
    marginTop: 2,
  },
  toggle: {
    width: 44,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  toggleOn: {
    backgroundColor: "rgba(129, 236, 255, 0.3)",
  },
  toggleKnob: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Color.textSecondary,
  },
  toggleKnobOn: {
    backgroundColor: Color.accent,
    alignSelf: "flex-end",
  },
  submitBtn: {
    backgroundColor: Color.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 8,
  },
  submitText: {
    fontSize: font.md,
    fontWeight: "700",
    color: Color.bg,
  },
  errorText: {
    color: Color.error,
    fontSize: font.base,
    textAlign: "center",
  },
});
