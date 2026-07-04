import { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Platform,
} from "react-native";
import {
  getAgentPrompt,
  setAgentPrompt,
  getAgentPromptPreview,
} from "@/services/api";
import { useAgentStore } from "@/stores/agentStore";

interface Props {
  data: Record<string, unknown>;
  onClose: () => void;
}

export default function PromptEditorModal({ data, onClose }: Props) {
  const agents = useAgentStore((s) => s.agents);
  const initialAgentId = String(data.id || (agents[0]?.id || ""));

  const [selectedAgent, setSelectedAgent] = useState<string>(initialAgentId);
  const [promptText, setPromptText] = useState("");
  const [promptPath, setPromptPath] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [suggestionName, setSuggestionName] = useState("");
  const [orModel, setOrModel] = useState("openrouter/auto");
  const [improveInstruction, setImproveInstruction] = useState("");
  const [suggestionPreview, setSuggestionPreview] = useState("");
  const [selectedSuggestion, setSelectedSuggestion] = useState("");

  const fetchPrompt = async (id: string) => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getAgentPrompt(id);
      setPromptText(res.prompt || "");
      setPromptPath(res.path || "");
    } catch {
      setError("Failed to load prompt for agent: " + id);
      setPromptText("");
      setPromptPath("");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPrompt(selectedAgent);
  }, [selectedAgent]);

  const handleApply = async () => {
    if (!selectedAgent) return;
    setSaving(true);
    setError(null);
    try {
      await setAgentPrompt(selectedAgent, promptText);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err: any) {
      setError(err?.message || "Failed to save prompt");
    } finally {
      setSaving(false);
    }
  };

  const togglePreview = useCallback(async () => {
    if (showPreview) {
      setShowPreview(false);
      return;
    }
    setShowPreview(true);
    if (!previewHtml) {
      setPreviewLoading(true);
      try {
        const preview = await getAgentPromptPreview(selectedAgent);
        setPreviewHtml((preview as any)?.rendered || (preview as any)?.preview || "No preview available");
      } catch {
        setPreviewHtml("Preview unavailable");
      } finally {
        setPreviewLoading(false);
      }
    }
  }, [showPreview, previewHtml, selectedAgent]);

  const handleInsertSuggestion = () => {
    if (suggestionPreview) {
      setPromptText((prev) => prev + "\n" + suggestionPreview);
    }
  };

  const handleReplaceWithSuggestion = () => {
    if (suggestionPreview) {
      setPromptText(suggestionPreview);
    }
  };

  if (agents.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>No agents registered to edit prompts.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.grid}>
        <View style={styles.col}>
          <Text style={styles.colTitle}>Select Agent</Text>
          <Text style={styles.help}>Choose an agent to edit its prompt file.</Text>
          <ScrollView style={styles.list}>
            {agents.map((agent) => (
              <Pressable
                key={agent.id}
                style={[
                  styles.listItem,
                  agent.id === selectedAgent && styles.listItemActive,
                ]}
                onPress={() => setSelectedAgent(agent.id)}
              >
                <View style={styles.listItemRow}>
                  <Text
                    style={[
                      styles.listItemName,
                      agent.id === selectedAgent && styles.listItemNameActive,
                    ]}
                  >
                    {agent.id}
                  </Text>
                  <Text
                    style={[
                      styles.listItemRole,
                      agent.id === selectedAgent && styles.listItemRoleActive,
                    ]}
                  >
                    {agent.role || "No Role"}
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        <View style={[styles.col, styles.colMid]}>
          <View style={styles.editorHead}>
            <View style={styles.editorLabelRow}>
              <Text style={styles.colTitle}>Editor</Text>
              <View style={styles.infoBadge}>
                <Text style={styles.infoBadgeText}>?</Text>
              </View>
            </View>
            <Pressable style={styles.varPreviewBtn} onPress={togglePreview}>
              <Text style={styles.varPreviewBtnText}>
                ⬡ {showPreview ? "HIDE PREVIEW" : "VAR PREVIEW"}
              </Text>
            </Pressable>
          </View>

          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="small" color="#81ECFF" />
              <Text style={styles.loadingText}>Loading prompt...</Text>
            </View>
          ) : (
            <>
              {promptPath ? (
                <Text style={styles.pathLabel}>{promptPath}</Text>
              ) : null}

              <TextInput
                style={styles.textArea}
                value={promptText}
                onChangeText={setPromptText}
                multiline
                textAlignVertical="top"
                placeholder="Enter instructions/prompt here..."
                placeholderTextColor="#3A4A5A"
                autoCapitalize="sentences"
                autoCorrect={false}
              />
            </>
          )}

          {showPreview && (
            <View style={styles.previewPanel}>
              <View style={styles.previewHead}>
                <Text style={styles.previewSectionTitle}>VARIABLE RESOLUTION</Text>
                <Pressable style={styles.refreshBtn}>
                  <Text style={styles.refreshBtnText}>↻</Text>
                </Pressable>
              </View>
              {previewLoading ? (
                <View style={styles.previewLoadingBox}>
                  <ActivityIndicator size="small" color="#81ECFF" />
                  <Text style={styles.previewLoadingText}>Resolving...</Text>
                </View>
              ) : previewHtml ? (
                <View style={styles.varTable}>
                  {(previewHtml as string).split("\n").slice(0, 20).map((line, i) => (
                    <Text key={i} style={styles.varLine}>{line}</Text>
                  ))}
                </View>
              ) : (
                <View style={styles.varTable}>
                  <Text style={styles.noVarText}>No {'{{variables}}'} detected in prompt.</Text>
                </View>
              )}
              <Text style={[styles.previewSectionTitle, { marginTop: 8 }]}>RENDERED PREVIEW</Text>
              <View style={styles.renderedPreview}>
                <Text style={styles.renderedText}>{previewHtml || "(no variables)"}</Text>
              </View>
            </View>
          )}

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
        </View>

        <View style={[styles.col, styles.colRight]}>
          <Text style={styles.colTitle}>Suggestions</Text>
          <Text style={styles.help}>Select a suggestion, edit text, save or improve with AI.</Text>

          <View style={styles.suggestSelectWrap}>
            <View style={styles.suggestSelect}>
              <Text style={styles.selectPlaceholder}>
                {selectedSuggestion || "Select a suggestion..."}
              </Text>
              <Text style={styles.chevron}>▼</Text>
            </View>
          </View>

          <View style={styles.suggestActions}>
            <Pressable style={styles.suggestBtn}>
              <Text style={styles.suggestBtnIcon}>+</Text>
              <Text style={styles.suggestBtnLabel}>NEW</Text>
            </Pressable>
            <Pressable style={styles.suggestBtn}>
              <Text style={styles.suggestBtnIcon}>✓</Text>
              <Text style={styles.suggestBtnLabel}>SAVE ITEM</Text>
            </Pressable>
            <Pressable style={styles.suggestBtn}>
              <Text style={styles.suggestBtnIcon}>🗑</Text>
              <Text style={styles.suggestBtnLabel}>DELETE ITEM</Text>
            </Pressable>
          </View>

          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>Suggestion Name</Text>
            <TextInput
              style={styles.fieldInput}
              value={suggestionName}
              onChangeText={setSuggestionName}
              placeholder="Suggestion name"
              placeholderTextColor="#3A4A5A"
            />
          </View>

          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>OpenRouter Model</Text>
            <TextInput
              style={styles.fieldInput}
              value={orModel}
              onChangeText={setOrModel}
              placeholder="openrouter/auto"
              placeholderTextColor="#3A4A5A"
            />
            <Text style={styles.fieldHelp}>
              e.g., openrouter/auto or specific model.
            </Text>
          </View>

          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>Improve Instruction</Text>
            <TextInput
              style={[styles.fieldInput, styles.fieldInputArea]}
              value={improveInstruction}
              onChangeText={setImproveInstruction}
              multiline
              placeholder="AI improvement instruction..."
              placeholderTextColor="#3A4A5A"
              textAlignVertical="top"
            />
            <Text style={styles.fieldHelp}>
              Sent as system instruction to AI improvement call.
            </Text>
          </View>

          <View style={styles.suggestActionRow}>
            <Pressable style={styles.suggestGhostBtn} onPress={handleInsertSuggestion}>
              <Text style={styles.suggestGhostBtnIcon}>+</Text>
              <Text style={styles.suggestGhostBtnLabel}>INSERT</Text>
            </Pressable>
            <Pressable style={styles.suggestGhostBtn} onPress={handleReplaceWithSuggestion}>
              <Text style={styles.suggestGhostBtnIcon}>≡</Text>
              <Text style={styles.suggestGhostBtnLabel}>REPLACE</Text>
            </Pressable>
            <Pressable style={styles.suggestPrimaryBtn}>
              <Text style={styles.suggestPrimaryBtnIcon}>★</Text>
              <Text style={styles.suggestPrimaryBtnLabel}>IMPROVE (AI)</Text>
            </Pressable>
          </View>

          <TextInput
            style={[styles.fieldInput, styles.suggestionPreviewArea]}
            value={suggestionPreview}
            onChangeText={setSuggestionPreview}
            multiline
            placeholder="Suggestion preview..."
            placeholderTextColor="#3A4A5A"
            textAlignVertical="top"
          />
        </View>
      </View>

      <View style={styles.footer}>
        <Pressable style={styles.closeBtn} onPress={onClose} disabled={saving}>
          <Text style={styles.closeBtnText}>CLOSE</Text>
        </Pressable>
        <Pressable
          style={[
            styles.applyBtn,
            saving && { opacity: 0.8 },
            saved && styles.applyBtnSaved,
          ]}
          onPress={handleApply}
          disabled={saving || !selectedAgent}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#080F18" />
          ) : (
            <Text style={styles.applyBtnText}>
              {saved ? "APPLIED" : "APPLY"}
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 40,
  },
  grid: {
    flex: 1,
    flexDirection: "row",
    minHeight: 0,
  },
  col: {
    width: 220,
    padding: 12,
    borderRightWidth: 1,
    borderRightColor: "rgba(255, 255, 255, 0.06)",
  },
  colMid: {
    flex: 1,
    width: undefined,
  },
  colRight: {
    width: 240,
    borderRightWidth: 0,
  },
  colTitle: {
    fontSize: 10,
    fontFamily: "JetBrains Mono",
    color: "#6F7682",
    textTransform: "uppercase",
    letterSpacing: 1.2,
    marginBottom: 4,
    fontWeight: "700",
  },
  help: {
    fontSize: 9,
    fontFamily: "JetBrains Mono",
    color: "#6F7682",
    marginBottom: 8,
    lineHeight: 13,
  },
  list: {
    flex: 1,
    maxHeight: undefined,
  },
  listItem: {
    padding: 8,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.14)",
    marginBottom: 6,
  },
  listItemActive: {
    backgroundColor: "rgba(129, 236, 255, 0.14)",
    borderColor: "rgba(129, 236, 255, 0.45)",
  },
  listItemRow: {},
  listItemName: {
    fontSize: 11,
    fontFamily: "JetBrains Mono",
    color: "#E8EEFC",
    fontWeight: "600",
  },
  listItemNameActive: {
    color: "#81ECFF",
  },
  listItemRole: {
    fontSize: 9,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
    marginTop: 2,
  },
  listItemRoleActive: {
    color: "#81ECFF",
  },
  editorHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  editorLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  infoBadge: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "rgba(129, 236, 255, 0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  infoBadgeText: {
    fontSize: 7,
    fontWeight: "700",
    color: "#81ECFF",
  },
  varPreviewBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
  },
  varPreviewBtnText: {
    fontSize: 8,
    fontWeight: "700",
    color: "#81ECFF",
    letterSpacing: 1,
    fontFamily: "Inter",
  },
  loadingBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 8,
    fontSize: 11,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
  },
  pathLabel: {
    fontSize: 10,
    fontFamily: "JetBrains Mono",
    color: "rgba(136, 153, 170, 0.7)",
    marginBottom: 4,
  },
  textArea: {
    flex: 1,
    minHeight: 300,
    backgroundColor: "#07131F",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.22)",
    color: "#E8EEFC",
    padding: 10,
    fontSize: 11,
    fontFamily: "JetBrains Mono",
    textAlignVertical: "top",
  },
  previewPanel: {
    marginTop: 8,
  },
  previewHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  previewSectionTitle: {
    fontSize: 9,
    fontFamily: "JetBrains Mono",
    color: "#81ECFF",
    textTransform: "uppercase",
    letterSpacing: 1,
    fontWeight: "700",
  },
  refreshBtn: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
  },
  refreshBtnText: {
    fontSize: 9,
    color: "#81ECFF",
  },
  previewLoadingBox: {
    padding: 12,
    alignItems: "center",
  },
  previewLoadingText: {
    marginTop: 6,
    fontSize: 10,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
  },
  varTable: {
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    borderRadius: 4,
    padding: 8,
    backgroundColor: "rgba(0, 0, 0, 0.2)",
    maxHeight: 120,
    overflow: "hidden",
  },
  varLine: {
    fontSize: 9,
    fontFamily: "JetBrains Mono",
    color: "#8899AA",
    lineHeight: 14,
  },
  noVarText: {
    fontSize: 9,
    fontFamily: "JetBrains Mono",
    color: "#6F7682",
  },
  renderedPreview: {
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.04)",
    borderRadius: 4,
    padding: 10,
    backgroundColor: "rgba(0, 0, 0, 0.3)",
    maxHeight: 140,
    overflow: "hidden",
  },
  renderedText: {
    fontSize: 9,
    fontFamily: "JetBrains Mono",
    color: "#6F7682",
    lineHeight: 14,
  },
  errorText: {
    color: "#FF716C",
    fontSize: 11,
    textAlign: "center",
    marginTop: 8,
    fontFamily: "JetBrains Mono",
  },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(129, 236, 255, 0.12)",
    backgroundColor: "rgba(8, 15, 24, 0.98)",
  },
  closeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  closeBtnText: {
    fontSize: 9,
    fontWeight: "700",
    color: "#A5ABB8",
    letterSpacing: 1,
    fontFamily: "Inter",
  },
  applyBtn: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "#81ECFF",
    backgroundColor: "#81ECFF",
  },
  applyBtnSaved: {
    backgroundColor: "#10B981",
    borderColor: "#10B981",
  },
  applyBtnText: {
    fontSize: 9,
    fontWeight: "700",
    color: "#080F18",
    letterSpacing: 1,
    fontFamily: "Inter",
  },
  suggestSelectWrap: {
    marginBottom: 8,
  },
  suggestSelect: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#07131F",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.22)",
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  selectPlaceholder: {
    fontSize: 10,
    fontFamily: "JetBrains Mono",
    color: "#6F7682",
  },
  chevron: {
    fontSize: 8,
    color: "#6F7682",
  },
  suggestActions: {
    flexDirection: "row",
    gap: 4,
    marginBottom: 8,
  },
  suggestBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
  },
  suggestBtnIcon: {
    fontSize: 8,
    color: "#81ECFF",
  },
  suggestBtnLabel: {
    fontSize: 7,
    fontWeight: "700",
    color: "#81ECFF",
    letterSpacing: 0.8,
    fontFamily: "Inter",
  },
  fieldRow: {
    marginBottom: 8,
  },
  fieldLabel: {
    fontSize: 9,
    fontFamily: "JetBrains Mono",
    color: "#6F7682",
    marginBottom: 3,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  fieldInput: {
    backgroundColor: "#07131F",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.22)",
    color: "#E8EEFC",
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 10,
    fontFamily: "JetBrains Mono",
  },
  fieldInputArea: {
    minHeight: 80,
    textAlignVertical: "top",
  },
  fieldHelp: {
    fontSize: 8,
    fontFamily: "JetBrains Mono",
    color: "#6F7682",
    marginTop: 3,
    lineHeight: 11,
  },
  suggestActionRow: {
    flexDirection: "row",
    gap: 4,
    marginBottom: 8,
  },
  suggestGhostBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  suggestGhostBtnIcon: {
    fontSize: 8,
    color: "#A5ABB8",
  },
  suggestGhostBtnLabel: {
    fontSize: 7,
    fontWeight: "700",
    color: "#A5ABB8",
    letterSpacing: 0.8,
    fontFamily: "Inter",
  },
  suggestPrimaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: "#81ECFF",
    backgroundColor: "#81ECFF",
  },
  suggestPrimaryBtnIcon: {
    fontSize: 8,
    color: "#080F18",
  },
  suggestPrimaryBtnLabel: {
    fontSize: 7,
    fontWeight: "700",
    color: "#080F18",
    letterSpacing: 0.8,
    fontFamily: "Inter",
  },
  suggestionPreviewArea: {
    minHeight: 200,
    textAlignVertical: "top",
  },
});
