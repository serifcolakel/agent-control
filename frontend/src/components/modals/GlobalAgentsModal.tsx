import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import { deleteGlobalAgent, getGlobalAgents, saveGlobalAgent } from "@/services/api";
import type { GlobalCliAgent } from "@/types";

interface Props {
  data: Record<string, unknown>;
  onClose: () => void;
}

const TOOLS = ["opencode", "claude", "codex", "gemini", "copilot"] as const;

export default function GlobalAgentsModal({ data }: Props) {
  const initialTool = (String(data.tool || "opencode") as (typeof TOOLS)[number]) || "opencode";
  const [tool, setTool] = useState<(typeof TOOLS)[number]>(TOOLS.includes(initialTool) ? initialTool : "opencode");
  const [agents, setAgents] = useState<GlobalCliAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState("");
  const [originalName, setOriginalName] = useState("");
  const [description, setDescription] = useState("");
  const [model, setModel] = useState("");
  const [mode, setMode] = useState("primary");
  const [content, setContent] = useState("");

  const load = useCallback(async (target: string) => {
    setLoading(true);
    try {
      setAgents(await getGlobalAgents(target));
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("globalAgents.errors.fetch"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(tool);
  }, [tool, load]);

  const resetForm = () => {
    setName("");
    setOriginalName("");
    setDescription("");
    setModel("");
    setMode("primary");
    setContent("");
    setShowForm(false);
    setError(null);
  };

  const openEdit = (agent: GlobalCliAgent) => {
    setName(agent.name);
    setOriginalName(agent.name);
    setDescription(agent.description || "");
    setModel(agent.model || "");
    setMode(agent.mode || "primary");
    setContent(agent.content || "");
    setShowForm(true);
    setError(null);
  };

  const handleSave = async () => {
    if (!name.trim() || !description.trim() || !content.trim()) {
      setError(t("globalAgents.errors.required"));
      return;
    }
    try {
      await saveGlobalAgent({
        tool,
        name: name.trim(),
        original_name: originalName || undefined,
        description: description.trim(),
        model: model.trim(),
        mode,
        content,
      });
      resetForm();
      await load(tool);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("globalAgents.errors.save"));
    }
  };

  const handleDelete = async (agent: GlobalCliAgent) => {
    try {
      await deleteGlobalAgent(tool, agent.name);
      await load(tool);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("globalAgents.errors.delete"));
    }
  };

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      <View style={styles.toolRow}>
        {TOOLS.map((item) => (
          <Pressable
            key={item}
            style={[styles.toolPill, tool === item && styles.toolPillActive]}
            onPress={() => {
              setTool(item);
              setShowForm(false);
            }}
            testID={`global-agents-tool-${item}`}
          >
            <Text style={[styles.toolPillText, tool === item && styles.toolPillTextActive]}>{item.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.hintRow}>
        <Text style={styles.hint}>{t("globalAgents.pathHint", { tool })}</Text>
        <Pressable
          style={styles.addBtn}
          onPress={() => {
            resetForm();
            setShowForm(true);
          }}
          testID="global-agents-add-button"
        >
          <Text style={styles.addBtnText}>{t("globalAgents.add")}</Text>
        </Pressable>
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {showForm ? (
        <View style={styles.form}>
          <Text style={styles.formTitle}>{t("globalAgents.formTitle", { tool })}</Text>

          <Text style={styles.label}>{t("globalAgents.name")}</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="fe-developer-agent"
            placeholderTextColor={Color.textMuted}
            autoCapitalize="none"
            testID="global-agents-name-input"
          />

          <Text style={styles.label}>{t("globalAgents.description")}</Text>
          <TextInput
            style={styles.input}
            value={description}
            onChangeText={setDescription}
            placeholder={t("globalAgents.descriptionPlaceholder")}
            placeholderTextColor={Color.textMuted}
            testID="global-agents-description-input"
          />

          <Text style={styles.label}>{t("globalAgents.model")}</Text>
          <TextInput
            style={styles.input}
            value={model}
            onChangeText={setModel}
            placeholder="anthropic/claude-sonnet-4"
            placeholderTextColor={Color.textMuted}
            autoCapitalize="none"
            testID="global-agents-model-input"
          />

          {tool === "opencode" ? (
            <>
              <Text style={styles.label}>{t("globalAgents.mode")}</Text>
              <View style={styles.modeRow}>
                {["primary", "subagent", "all"].map((m) => (
                  <Pressable
                    key={m}
                    style={[styles.modePill, mode === m && styles.modePillActive]}
                    onPress={() => setMode(m)}
                  >
                    <Text style={[styles.modeText, mode === m && styles.modeTextActive]}>{m}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}

          <Text style={styles.label}>{t("globalAgents.content")}</Text>
          <TextInput
            style={[styles.input, styles.textarea]}
            value={content}
            onChangeText={setContent}
            placeholder={t("globalAgents.contentPlaceholder")}
            placeholderTextColor={Color.textMuted}
            multiline
            testID="global-agents-content-input"
          />

          <View style={styles.formActions}>
            <Pressable style={styles.saveBtn} onPress={handleSave} testID="global-agents-save-button">
              <Text style={styles.saveBtnText}>{t("globalAgents.save")}</Text>
            </Pressable>
            <Pressable style={styles.cancelBtn} onPress={resetForm} testID="global-agents-cancel-button">
              <Text style={styles.cancelBtnText}>{t("globalAgents.cancel")}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color={Color.accent} />
        </View>
      ) : agents.length === 0 ? (
        <Text style={styles.empty}>{t("globalAgents.empty")}</Text>
      ) : (
        <View style={styles.list}>
          {agents.map((agent) => (
            <View key={`${agent.tool}-${agent.name}`} style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardName}>{agent.name}</Text>
                {agent.model ? <Text style={styles.cardModel}>{agent.model}</Text> : null}
              </View>
              <Text style={styles.cardDesc} numberOfLines={2}>
                {agent.description}
              </Text>
              <View style={styles.cardActions}>
                <Pressable
                  style={styles.editBtn}
                  onPress={() => openEdit(agent)}
                  testID={`global-agents-edit-${agent.name}`}
                >
                  <Text style={styles.editBtnText}>{t("globalAgents.edit")}</Text>
                </Pressable>
                <Pressable
                  style={styles.deleteBtn}
                  onPress={() => handleDelete(agent)}
                  testID={`global-agents-delete-${agent.name}`}
                >
                  <Text style={styles.deleteBtnText}>{t("globalAgents.delete")}</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  toolRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  toolPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  toolPillActive: {
    borderColor: Color.accent,
    backgroundColor: "rgba(129,236,255,0.1)",
  },
  toolPillText: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    color: Color.textSecondary,
  },
  toolPillTextActive: { color: Color.accent },
  hintRow: {
    marginTop: 14,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  hint: {
    flex: 1,
    fontSize: font.mini,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
  },
  addBtn: {
    backgroundColor: Color.accent,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  addBtnText: {
    color: Color.bg,
    fontSize: font.xs,
    fontWeight: "700",
    fontFamily: FontFamily.display,
  },
  form: {
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.15)",
    borderRadius: 8,
    padding: 12,
    marginBottom: 14,
    gap: 6,
    backgroundColor: "rgba(0,0,0,0.2)",
  },
  formTitle: {
    color: Color.accent,
    fontSize: font.sm,
    fontWeight: "700",
    fontFamily: FontFamily.display,
    marginBottom: 4,
  },
  label: {
    color: Color.textSecondary,
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
    marginTop: 6,
  },
  input: {
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: Color.text,
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
  },
  textarea: { minHeight: 110, textAlignVertical: "top" },
  modeRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  modePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  modePillActive: { borderColor: Color.accent, backgroundColor: "rgba(129,236,255,0.1)" },
  modeText: { fontSize: font.mini, color: Color.textSecondary, fontFamily: FontFamily.mono },
  modeTextActive: { color: Color.accent },
  formActions: { flexDirection: "row", gap: 8, marginTop: 12 },
  saveBtn: {
    backgroundColor: Color.accent,
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  saveBtnText: { color: Color.bg, fontWeight: "700", fontSize: font.xs, fontFamily: FontFamily.display },
  cancelBtn: {
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  cancelBtnText: { color: Color.textSecondary, fontSize: font.xs, fontFamily: FontFamily.display },
  center: { padding: 24, alignItems: "center" },
  empty: {
    color: Color.textMuted,
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    textAlign: "center",
    paddingVertical: 24,
  },
  list: { gap: 8 },
  card: {
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    borderRadius: 8,
    padding: 10,
    backgroundColor: "rgba(0,0,0,0.15)",
    gap: 5,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  cardName: { flex: 1, color: Color.text, fontSize: font.sm, fontWeight: "600", fontFamily: FontFamily.mono },
  cardModel: { color: Color.accent, fontSize: font.mini, fontFamily: FontFamily.mono },
  cardDesc: { color: Color.textSecondary, fontSize: font.xs, lineHeight: 16 },
  cardActions: { flexDirection: "row", gap: 8, marginTop: 4 },
  editBtn: {
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.25)",
    borderRadius: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  editBtnText: { color: Color.accent, fontSize: font.mini, fontFamily: FontFamily.display },
  deleteBtn: {
    borderWidth: 1,
    borderColor: "rgba(255,113,108,0.25)",
    borderRadius: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  deleteBtnText: { color: Color.error, fontSize: font.mini, fontFamily: FontFamily.display },
  errorText: {
    color: Color.error,
    fontSize: font.xs,
    marginBottom: 8,
    fontFamily: FontFamily.mono,
  },
});
