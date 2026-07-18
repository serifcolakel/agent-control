import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import { createAgent, getAgents } from "@/services/api";
import { useAgentStore } from "@/stores/agentStore";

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
  const [launchdMode, setLaunchdMode] = useState("daemon");
  const [cronExpression, setCronExpression] = useState("");
  const [runWithoutTasks, setRunWithoutTasks] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    if (!agentId.trim() || !role.trim()) {
      setError(t("createAgent.errors.idAndRoleRequired"));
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
      const errMsg = (res as { error?: string })?.error;
      if (errMsg) throw new Error(errMsg);
      const updated = await getAgents();
      setAgents(updated);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("createAgent.errors.failedToCreate"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 520 }}>
      <View style={styles.form}>
        <View style={styles.field}>
          <Text style={styles.label}>{t("createAgent.fieldLabels.agentId")}</Text>
          <TextInput
            style={[styles.input, styles.monoInput]}
            value={agentId}
            onChangeText={setAgentId}
            placeholder={t("createAgent.placeholders.agentId")}
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
            autoCorrect={false}
            testID="create-agent-id-input"
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("createAgent.fieldLabels.role")}</Text>
          <TextInput
            style={styles.input}
            value={role}
            onChangeText={setRole}
            placeholder={t("createAgent.placeholders.role")}
            placeholderTextColor="#4A5568"
            testID="create-agent-role-input"
          />
        </View>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={[styles.field, { flex: 1 }]}>
            <Text style={styles.label}>{t("createAgent.fieldLabels.emoji")}</Text>
            <TextInput
              style={styles.input}
              value={emoji}
              onChangeText={setEmoji}
              placeholder="🤖"
              placeholderTextColor="#4A5568"
              testID="create-agent-emoji-input"
            />
          </View>
          <View style={[styles.field, { flex: 2 }]}>
            <Text style={styles.label}>{t("createAgent.fieldLabels.colorGlowHex")}</Text>
            <TextInput
              style={styles.input}
              value={color}
              onChangeText={setColor}
              placeholder={Color.accent}
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
              testID="create-agent-color-input"
            />
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("createAgent.fieldLabels.provider")}</Text>
          <View style={styles.pickerRow}>
            {PROVIDERS.map((p) => (
              <Pressable
                key={p}
                style={[styles.pickerOption, provider === p && styles.pickerOptionActive]}
                onPress={() => setProvider(p)}
                testID={`create-agent-provider-option-${p}`}
              >
                <Text style={[styles.pickerText, provider === p && styles.pickerTextActive]}>{p}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("createAgent.fieldLabels.model")}</Text>
          <TextInput
            style={styles.input}
            value={model}
            onChangeText={setModel}
            placeholder={t("createAgent.placeholders.model")}
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
            autoCorrect={false}
            testID="create-agent-model-input"
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("createAgent.fieldLabels.workingDirectory")}</Text>
          <TextInput
            style={[styles.input, styles.monoInput]}
            value={workingDir}
            onChangeText={setWorkingDir}
            placeholder="."
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
            autoCorrect={false}
            testID="create-agent-working-dir-input"
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("createAgent.fieldLabels.taskSourceType")}</Text>
          <View style={styles.pickerRow}>
            {TASK_SOURCES.map((ts) => (
              <Pressable
                key={ts}
                style={[styles.pickerOption, taskSource === ts && styles.pickerOptionActive]}
                onPress={() => setTaskSource(ts)}
                testID={`create-agent-task-source-option-${ts}`}
              >
                <Text style={[styles.pickerText, taskSource === ts && styles.pickerTextActive]}>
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
                ? t("createAgent.fieldLabels.taskFolderPath")
                : taskSource === "github"
                  ? t("createAgent.fieldLabels.repositoryOwnerRepo")
                  : t("createAgent.fieldLabels.linearTeamIdentifier")}
            </Text>
            <TextInput
              style={[styles.input, styles.monoInput]}
              value={taskPath}
              onChangeText={setTaskPath}
              placeholder={t("createAgent.placeholders.taskPath")}
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
              autoCorrect={false}
              testID="create-agent-task-path-input"
            />
          </View>
        )}

        {/* Collapsible Advanced section */}
        <Pressable
          style={styles.advancedToggle}
          onPress={() => setShowAdvanced((v) => !v)}
          testID="create-agent-advanced-toggle-button"
        >
          <Text style={styles.advancedToggleText}>
            {showAdvanced ? t("createAgent.toggle.hideAdvanced") : t("createAgent.toggle.showAdvanced")}
          </Text>
        </Pressable>

        {showAdvanced && (
          <View style={styles.advancedBlock}>
            <View style={styles.field}>
              <Text style={styles.label}>{t("createAgent.fieldLabels.cliBinaryPath")}</Text>
              <TextInput
                style={[styles.input, styles.monoInput]}
                value={cliBinaryPath}
                onChangeText={setCliBinaryPath}
                placeholder={t("createAgent.placeholders.cliBinaryPath")}
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
                testID="create-agent-cli-binary-input"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t("createAgent.fieldLabels.cliToolType")}</Text>
              <View style={styles.pickerRow}>
                {["opencode", "codex", "custom"].map((tool) => (
                  <Pressable
                    key={tool}
                    style={[styles.pickerOption, cliTool === tool && styles.pickerOptionActive]}
                    onPress={() => setCliTool(tool)}
                    testID={`create-agent-cli-tool-option-${tool}`}
                  >
                    <Text style={[styles.pickerText, cliTool === tool && styles.pickerTextActive]}>{tool}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t("createAgent.fieldLabels.cliCommandTemplate")}</Text>
              <TextInput
                style={[styles.input, styles.monoInput]}
                value={cliCommand}
                onChangeText={setCliCommand}
                placeholder={t("createAgent.placeholders.cliCommand")}
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
                testID="create-agent-cli-command-input"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t("createAgent.fieldLabels.launchdExecMode")}</Text>
              <View style={styles.pickerRow}>
                {["daemon", "agent"].map((mode) => (
                  <Pressable
                    key={mode}
                    style={[styles.pickerOption, launchdMode === mode && styles.pickerOptionActive]}
                    onPress={() => setLaunchdMode(mode)}
                    testID={`create-agent-launchd-mode-option-${mode}`}
                  >
                    <Text style={[styles.pickerText, launchdMode === mode && styles.pickerTextActive]}>{mode}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t("createAgent.fieldLabels.cronExpression")}</Text>
              <TextInput
                style={[styles.input, styles.monoInput]}
                value={cronExpression}
                onChangeText={setCronExpression}
                placeholder={t("createAgent.placeholders.cronExpression")}
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
                testID="create-agent-cron-expression-input"
              />
            </View>

            <View style={styles.toggleRow}>
              <View>
                <Text style={styles.label}>{t("createAgent.fieldLabels.runWithoutTasks")}</Text>
                <Text style={styles.hint}>{t("createAgent.hints.runWithoutTasks")}</Text>
              </View>
              <Pressable
                style={[styles.toggle, runWithoutTasks && styles.toggleOn]}
                onPress={() => setRunWithoutTasks((v) => !v)}
                testID="create-agent-run-without-tasks-switch"
              >
                <View style={[styles.toggleKnob, runWithoutTasks && styles.toggleKnobOn]} />
              </Pressable>
            </View>
          </View>
        )}

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <Pressable
          style={({ pressed }) => [styles.submitBtn, pressed && { opacity: 0.85 }, saving && { opacity: 0.8 }]}
          onPress={handleCreate}
          disabled={saving}
          testID="create-agent-submit-button"
        >
          {saving ? (
            <ActivityIndicator color={Color.bg} />
          ) : (
            <Text style={styles.submitText}>{t("createAgent.submitButton")}</Text>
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
