import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import { deleteAgent, getAgents, updateAgent } from "@/services/api";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";

interface EditAgentModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

const PROVIDERS = ["cli", "opencode", "codex"] as const;
const TASK_SOURCES = ["linear", "github", "local", "none"] as const;

export default function EditAgentModal({ data, onClose }: EditAgentModalProps) {
  const agentId = String(data.id || "");
  const agents = useAgentStore((s) => s.agents);
  const setAgents = useAgentStore((s) => s.setAgents);
  const selectAgent = useUiStore((s) => s.selectAgent);

  const agent = agents.find((a) => a.id === agentId);

  const [role, setRole] = useState(agent?.role || "");
  const [emoji, setEmoji] = useState(agent?.emoji || "🤖");
  const [color, setColor] = useState(agent?.color || Color.accent);
  const [provider, setProvider] = useState<string>(agent?.provider || "cli");
  const [model, setModel] = useState(agent?.model || "");
  const [workingDir, setWorkingDir] = useState(agent?.runtime?.working_dir || ".");

  const initialTaskSourceType = agent?.task_source?.type || "local";
  const [taskSource, setTaskSource] = useState<string>(initialTaskSourceType);
  const [taskPath, setTaskPath] = useState(
    initialTaskSourceType === "local"
      ? agent?.task_source?.path || ""
      : initialTaskSourceType === "github"
        ? agent?.task_source?.repo || ""
        : agent?.task_source?.team || "",
  );

  // Advanced configurations
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [cliBinaryPath, setCliBinaryPath] = useState(agent?.cli_binary_path || "");
  const [cliTool, setCliTool] = useState(agent?.cli_tool || "opencode");
  const [cliCommand, setCliCommand] = useState(agent?.cli_command || "");
  const [launchdMode, setLaunchdMode] = useState(agent?.launchd?.mode || "daemon");

  const [runWithoutTasks, setRunWithoutTasks] = useState<boolean>(agent?.runtime?.run_without_tasks || false);
  const [cronExpression, setCronExpression] = useState(agent?.launchd?.cron_expression || "");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!agent) return null;

  const handleSave = async () => {
    if (!role.trim()) {
      setError(t("editAgent.errors.roleRequired"));
      return;
    }

    setSaving(true);
    setError(null);

    const payload = {
      role: role.trim(),
      emoji: emoji.trim(),
      color: color.trim(),
      provider: provider,
      model: model.trim(),
      enabled: agent.enabled,
      cli_binary_path: cliBinaryPath.trim() || undefined,
      cli_tool: cliTool.trim() || undefined,
      cli_command: cliCommand.trim() || undefined,
      runtime: {
        ...agent.runtime,
        working_dir: workingDir.trim() || ".",
        run_without_tasks: runWithoutTasks,
      },
      task_source: {
        type: taskSource,
        path: taskSource === "local" ? taskPath.trim() : undefined,
        repo: taskSource === "github" ? taskPath.trim() : undefined,
        team: taskSource === "linear" ? taskPath.trim() : undefined,
      },
      launchd: {
        ...agent.launchd,
        mode: launchdMode,
        cron_expression: cronExpression.trim() || undefined,
      },
    };

    try {
      const res = await updateAgent(agentId, payload);
      const errMsg = (res as { error?: string })?.error;
      if (errMsg) throw new Error(errMsg);
      const updated = await getAgents();
      setAgents(updated);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("editAgent.errors.failedToUpdate"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    const performDelete = async () => {
      setSaving(true);
      setError(null);
      try {
        await deleteAgent(agentId);
        selectAgent(null);
        const updated = await getAgents();
        setAgents(updated);
        onClose();
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : t("editAgent.errors.failedToDelete"));
        setSaving(false);
      }
    };

    if (typeof window !== "undefined" && typeof window.confirm === "function") {
      if (window.confirm(t("editAgent.deleteAlert.confirmMessage", { agentId }))) {
        performDelete();
      }
    } else {
      Alert.alert(t("editAgent.deleteAlert.title"), t("editAgent.deleteAlert.confirmMessage", { agentId }), [
        { text: t("modal.cancel"), style: "cancel" },
        { text: t("common.delete"), style: "destructive", onPress: performDelete },
      ]);
    }
  };

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 520 }}>
      <View style={styles.form}>
        <View style={styles.field}>
          <Text style={styles.label}>{t("editAgent.fieldLabels.agentIdImmutable")}</Text>
          <TextInput
            style={[styles.input, styles.monoInput, styles.inputDisabled]}
            value={agentId}
            editable={false}
            selectTextOnFocus={false}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("editAgent.fieldLabels.role")}</Text>
          <TextInput
            style={styles.input}
            value={role}
            onChangeText={setRole}
            placeholder={t("editAgent.placeholders.role")}
            placeholderTextColor="#4A5568"
            testID="edit-agent-role-input"
          />
        </View>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={[styles.field, { flex: 1 }]}>
            <Text style={styles.label}>{t("editAgent.fieldLabels.emoji")}</Text>
            <TextInput
              style={styles.input}
              value={emoji}
              onChangeText={setEmoji}
              placeholder="🤖"
              placeholderTextColor="#4A5568"
              testID="edit-agent-emoji-input"
            />
          </View>
          <View style={[styles.field, { flex: 2 }]}>
            <Text style={styles.label}>{t("editAgent.fieldLabels.colorGlow")}</Text>
            <TextInput
              style={styles.input}
              value={color}
              onChangeText={setColor}
              placeholder={Color.accent}
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
              testID="edit-agent-color-input"
            />
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("editAgent.fieldLabels.provider")}</Text>
          <View style={styles.pickerRow}>
            {PROVIDERS.map((p) => (
              <Pressable
                key={p}
                style={[styles.pickerOption, provider === p && styles.pickerOptionActive]}
                onPress={() => setProvider(p)}
                testID={`edit-agent-provider-option-${p}`}
              >
                <Text style={[styles.pickerText, provider === p && styles.pickerTextActive]}>{p}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("editAgent.fieldLabels.model")}</Text>
          <TextInput
            style={styles.input}
            value={model}
            onChangeText={setModel}
            placeholder={t("editAgent.placeholders.model")}
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
            autoCorrect={false}
            testID="edit-agent-model-input"
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("editAgent.fieldLabels.workingDirectory")}</Text>
          <TextInput
            style={[styles.input, styles.monoInput]}
            value={workingDir}
            onChangeText={setWorkingDir}
            placeholder="."
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
            autoCorrect={false}
            testID="edit-agent-working-dir-input"
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("editAgent.fieldLabels.taskSourceType")}</Text>
          <View style={styles.pickerRow}>
            {TASK_SOURCES.map((ts) => (
              <Pressable
                key={ts}
                style={[styles.pickerOption, taskSource === ts && styles.pickerOptionActive]}
                onPress={() => setTaskSource(ts)}
                testID={`edit-agent-task-source-option-${ts}`}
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
                ? t("editAgent.fieldLabels.taskFolderPath")
                : taskSource === "github"
                  ? t("editAgent.fieldLabels.repositoryOwnerRepo")
                  : t("editAgent.fieldLabels.linearTeamIdentifier")}
            </Text>
            <TextInput
              style={[styles.input, styles.monoInput]}
              value={taskPath}
              onChangeText={setTaskPath}
              placeholder={t("editAgent.placeholders.taskPath")}
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
              autoCorrect={false}
              testID="edit-agent-task-path-input"
            />
          </View>
        )}

        {/* Collapsible Advanced section */}
        <Pressable
          style={styles.advancedToggle}
          onPress={() => setShowAdvanced((v) => !v)}
          testID="edit-agent-advanced-toggle-button"
        >
          <Text style={styles.advancedToggleText}>
            {showAdvanced ? t("editAgent.toggle.hideAdvanced") : t("editAgent.toggle.showAdvanced")}
          </Text>
        </Pressable>

        {showAdvanced && (
          <View style={styles.advancedBlock}>
            <View style={styles.field}>
              <Text style={styles.label}>{t("editAgent.fieldLabels.cliBinaryPath")}</Text>
              <TextInput
                style={[styles.input, styles.monoInput]}
                value={cliBinaryPath}
                onChangeText={setCliBinaryPath}
                placeholder={t("editAgent.placeholders.cliBinaryPath")}
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
                testID="edit-agent-cli-binary-input"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t("editAgent.fieldLabels.cliToolType")}</Text>
              <View style={styles.pickerRow}>
                {["opencode", "codex", "custom"].map((tool) => (
                  <Pressable
                    key={tool}
                    style={[styles.pickerOption, cliTool === tool && styles.pickerOptionActive]}
                    onPress={() => setCliTool(tool)}
                    testID={`edit-agent-cli-tool-option-${tool}`}
                  >
                    <Text style={[styles.pickerText, cliTool === tool && styles.pickerTextActive]}>{tool}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t("editAgent.fieldLabels.cliCommandTemplate")}</Text>
              <TextInput
                style={[styles.input, styles.monoInput]}
                value={cliCommand}
                onChangeText={setCliCommand}
                placeholder={t("editAgent.placeholders.cliCommand")}
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
                testID="edit-agent-cli-command-input"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t("editAgent.fieldLabels.launchdExecMode")}</Text>
              <View style={styles.pickerRow}>
                {["daemon", "agent"].map((mode) => (
                  <Pressable
                    key={mode}
                    style={[styles.pickerOption, launchdMode === mode && styles.pickerOptionActive]}
                    onPress={() => setLaunchdMode(mode)}
                    testID={`edit-agent-launchd-mode-option-${mode}`}
                  >
                    <Text style={[styles.pickerText, launchdMode === mode && styles.pickerTextActive]}>{mode}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t("editAgent.fieldLabels.cronExpression")}</Text>
              <TextInput
                style={[styles.input, styles.monoInput]}
                value={cronExpression}
                onChangeText={setCronExpression}
                placeholder={t("editAgent.placeholders.cronExpression")}
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
                testID="edit-agent-cron-expression-input"
              />
            </View>

            <View style={styles.toggleRow}>
              <View>
                <Text style={styles.label}>{t("editAgent.fieldLabels.runWithoutTasks")}</Text>
                <Text style={styles.hint}>{t("editAgent.hints.runWithoutTasks")}</Text>
              </View>
              <Pressable
                style={[styles.toggle, runWithoutTasks && styles.toggleOn]}
                onPress={() => setRunWithoutTasks((v) => !v)}
                testID="edit-agent-run-without-tasks-switch"
              >
                <View style={[styles.toggleKnob, runWithoutTasks && styles.toggleKnobOn]} />
              </Pressable>
            </View>
          </View>
        )}

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <View style={styles.buttonRow}>
          <Pressable
            style={({ pressed }) => [styles.saveBtn, pressed && { opacity: 0.85 }, saving && { opacity: 0.8 }]}
            onPress={handleSave}
            disabled={saving}
            testID="edit-agent-save-button"
          >
            {saving ? (
              <ActivityIndicator color={Color.bg} />
            ) : (
              <Text style={styles.saveText}>{t("editAgent.buttons.saveDetails")}</Text>
            )}
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.deleteBtn, pressed && { opacity: 0.85 }, saving && { opacity: 0.8 }]}
            onPress={handleDelete}
            disabled={saving}
            testID="edit-agent-delete-button"
          >
            <Text style={styles.deleteText}>{t("editAgent.buttons.deleteAgent")}</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: {
    padding: 40,
    alignItems: "center",
    justifyContent: "center",
  },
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
  inputDisabled: {
    backgroundColor: Color.card,
    borderColor: "rgba(255, 255, 255, 0.05)",
    color: Color.textSecondary,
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
  buttonRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 8,
  },
  saveBtn: {
    flex: 2,
    backgroundColor: Color.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  saveText: {
    fontSize: font.md,
    fontWeight: "700",
    color: Color.bg,
  },
  deleteBtn: {
    flex: 1,
    backgroundColor: "rgba(255, 113, 108, 0.1)",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 113, 108, 0.2)",
  },
  deleteText: {
    fontSize: font.md,
    fontWeight: "700",
    color: Color.error,
  },
  errorText: {
    color: Color.error,
    fontSize: font.base,
    textAlign: "center",
  },
});
