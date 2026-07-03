import { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { getAgentPrompt, setAgentPrompt } from "@/services/api";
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
  const [showAgentList, setShowAgentList] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPrompt = async (id: string) => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getAgentPrompt(id);
      setPromptText(res.prompt || "");
      setPromptPath(res.path || "");
    } catch (err: any) {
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

  const handleAgentSelect = (agentId: string) => {
    setSelectedAgent(agentId);
    setShowAgentList(false);
  };

  const handleSave = async () => {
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

  if (agents.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>No agents registered to edit prompts.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.agentSelector}>
        <Text style={styles.selectorLabel}>Select Agent</Text>
        <Pressable
          style={({ pressed }) => [
            styles.selectorBtn,
            pressed && styles.pressed,
          ]}
          onPress={() => setShowAgentList((v) => !v)}
        >
          <Text style={styles.selectorValue}>{selectedAgent || "Select Agent..."}</Text>
          <Text style={styles.chevron}>
            {showAgentList ? "\u25B2" : "\u25BC"}
          </Text>
        </Pressable>

        {showAgentList && (
          <View style={styles.dropdown}>
            {agents.map((agent) => (
              <Pressable
                key={agent.id}
                style={({ pressed }) => [
                  styles.dropdownItem,
                  agent.id === selectedAgent && styles.dropdownActive,
                  pressed && styles.pressed,
                ]}
                onPress={() => handleAgentSelect(agent.id)}
              >
                <Text
                  style={[
                    styles.dropdownText,
                    agent.id === selectedAgent && styles.dropdownTextActive,
                  ]}
                >
                  {agent.id} ({agent.role || "No Role"})
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      {loading ? (
        <View style={[styles.center, { flex: 1 }]}>
          <ActivityIndicator size="large" color="#81ECFF" />
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          {promptPath ? (
            <Text style={styles.pathLabel} numberOfLines={1}>
              File Path: {promptPath}
            </Text>
          ) : null}

          <TextInput
            style={styles.textArea}
            value={promptText}
            onChangeText={setPromptText}
            multiline
            textAlignVertical="top"
            placeholder="Enter instructions/prompt here..."
            placeholderTextColor="#8899AA"
            autoCapitalize="sentences"
            autoCorrect={false}
          />
        </ScrollView>
      )}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <View style={styles.footer}>
        <Pressable style={styles.cancelBtn} onPress={onClose} disabled={saving}>
          <Text style={styles.cancelBtnText}>Close</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.saveBtn,
            pressed && styles.pressed,
            saving && { opacity: 0.8 },
          ]}
          onPress={handleSave}
          disabled={saving || !selectedAgent}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#080F18" />
          ) : (
            <Text style={styles.saveBtnText}>
              {saved ? "Saved" : "Save Prompt"}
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
    maxHeight: 520,
  },
  center: {
    padding: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  agentSelector: {
    marginBottom: 12,
  },
  selectorLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: "#8899AA",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  selectorBtn: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#080F18",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
  },
  selectorValue: {
    fontSize: 14,
    fontWeight: "600",
    color: "#E8EEFC",
  },
  chevron: {
    fontSize: 10,
    color: "#8899AA",
  },
  dropdown: {
    backgroundColor: "#080F18",
    borderRadius: 8,
    marginTop: 4,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
    maxHeight: 160,
    overflow: "hidden",
  },
  dropdownItem: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.04)",
  },
  dropdownActive: {
    backgroundColor: "rgba(129, 236, 255, 0.08)",
  },
  dropdownText: {
    fontSize: 13,
    color: "#8899AA",
  },
  dropdownTextActive: {
    color: "#81ECFF",
    fontWeight: "600",
  },
  scroll: {
    paddingBottom: 12,
    gap: 8,
  },
  pathLabel: {
    fontSize: 11,
    fontFamily: "JetBrains Mono",
    color: "rgba(136, 153, 170, 0.7)",
  },
  textArea: {
    backgroundColor: "#080F18",
    borderRadius: 10,
    padding: 14,
    fontSize: 13,
    color: "#E8EEFC",
    lineHeight: 20,
    minHeight: 220,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    fontFamily: "JetBrains Mono",
  },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.06)",
    marginTop: 10,
  },
  cancelBtn: {
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderRadius: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  cancelBtnText: {
    color: "#8899AA",
    fontSize: 14,
    fontWeight: "600",
  },
  saveBtn: {
    backgroundColor: "#81ECFF",
    borderRadius: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
    minWidth: 110,
    alignItems: "center",
  },
  saveBtnText: {
    color: "#080F18",
    fontSize: 14,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.7,
  },
  errorText: {
    color: "#FF716C",
    fontSize: 13,
    textAlign: "center",
    marginVertical: 10,
  },
});
