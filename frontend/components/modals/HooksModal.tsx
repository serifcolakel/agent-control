import { useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  TextInput,
} from "react-native";
import { getHooks, createHook, updateHook, deleteHook } from "@/services/api";
import { useAgentStore } from "@/stores/agentStore";
import type { Hook } from "@/types";

interface Props {
  data: Record<string, unknown>;
  onClose: () => void;
}

const TRIGGERS = ["pre", "post", "error", "watch"] as const;
const HOOK_TYPES = ["command", "webhook"] as const;

export default function HooksModal({ data, onClose }: Props) {
  const agents = useAgentStore((s) => s.agents);
  const targetAgentId = String(data.id || data.agent_id || "");

  const [hooks, setHooks] = useState<Hook[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // New hook form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [agentId, setAgentId] = useState(targetAgentId || (agents[0]?.id || ""));
  const [trigger, setTrigger] = useState<"pre" | "post" | "error" | "watch">("post");
  const [hookType, setHookType] = useState<"command" | "webhook">("webhook");
  const [command, setCommand] = useState("");
  const [url, setUrl] = useState("");
  const [headersJson, setHeadersJson] = useState("{}");
  const [timeout, setTimeoutSec] = useState("10");

  const fetchHooks = async () => {
    try {
      const data = await getHooks(targetAgentId ? targetAgentId : undefined);
      setHooks(data || []);
    } catch (err: any) {
      setError("Failed to fetch hooks list");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHooks();
  }, [targetAgentId]);

  const handleToggleEnabled = async (hook: Hook) => {
    try {
      await updateHook(hook.id, { enabled: !hook.enabled });
      await fetchHooks();
    } catch (err: any) {
      setError("Failed to update hook status");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteHook(id);
      await fetchHooks();
    } catch (err: any) {
      setError("Failed to delete hook");
    }
  };

  const handleAddHook = async () => {
    if (!agentId) {
      setError("Agent ID is required");
      return;
    }
    if (hookType === "command" && !command.trim()) {
      setError("Command string is required");
      return;
    }
    if (hookType === "webhook" && !url.trim()) {
      setError("Webhook URL is required");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const payload = {
        agent_id: agentId,
        trigger,
        hook_type: hookType,
        command: hookType === "command" ? command.trim() : "",
        url: hookType === "webhook" ? url.trim() : "",
        headers_json: hookType === "webhook" ? headersJson.trim() : "{}",
        timeout: parseInt(timeout, 10) || 10,
        enabled: true,
        abort_on_fail: false,
      };
      await createHook(payload);
      setShowAddForm(false);
      setCommand("");
      setUrl("");
      setHeadersJson("{}");
      await fetchHooks();
    } catch (err: any) {
      setError(err?.message || "Failed to create hook");
      setLoading(false);
    }
  };

  if (loading && hooks.length === 0) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#81ECFF" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        {hooks.map((hook) => (
          <View key={hook.id} style={styles.row}>
            <View style={styles.rowTop}>
              <View style={styles.rowInfo}>
                <Text style={styles.trigger}>
                  {hook.agent_id} · {hook.trigger.toUpperCase()}
                </Text>
                <View
                  style={[
                    styles.badge,
                    hook.hook_type === "webhook"
                      ? styles.badgeWebhook
                      : styles.badgeCommand,
                  ]}
                >
                  <Text style={styles.badgeText}>{hook.hook_type}</Text>
                </View>
              </View>
              <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
                <Pressable
                  style={[styles.toggle, hook.enabled && styles.toggleOn]}
                  onPress={() => handleToggleEnabled(hook)}
                >
                  <View
                    style={[
                      styles.toggleKnob,
                      hook.enabled && styles.toggleKnobOn,
                    ]}
                  />
                </Pressable>
                <Pressable
                  style={styles.deleteMiniBtn}
                  onPress={() => handleDelete(hook.id)}
                >
                  <Text style={styles.deleteMiniText}>✕</Text>
                </Pressable>
              </View>
            </View>
            <Text style={styles.target} numberOfLines={1}>
              {hook.hook_type === "webhook" ? hook.url : hook.command}
            </Text>
          </View>
        ))}

        {hooks.length === 0 && !showAddForm && (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No hooks configured</Text>
          </View>
        )}

        {showAddForm ? (
          <View style={styles.addForm}>
            <Text style={styles.formTitle}>Add New Hook</Text>

            <Text style={styles.formLabel}>Agent</Text>
            <View style={styles.pickerRow}>
              {agents.map((a) => (
                <Pressable
                  key={a.id}
                  style={[
                    styles.pickerOption,
                    agentId === a.id && styles.pickerOptionActive,
                  ]}
                  onPress={() => setAgentId(a.id)}
                >
                  <Text
                    style={[
                      styles.pickerText,
                      agentId === a.id && styles.pickerTextActive,
                    ]}
                  >
                    {a.id}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.formLabel}>Trigger</Text>
            <View style={styles.pickerRow}>
              {TRIGGERS.map((t) => (
                <Pressable
                  key={t}
                  style={[
                    styles.pickerOption,
                    trigger === t && styles.pickerOptionActive,
                  ]}
                  onPress={() => setTrigger(t)}
                >
                  <Text
                    style={[
                      styles.pickerText,
                      trigger === t && styles.pickerTextActive,
                    ]}
                  >
                    {t.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.formLabel}>Hook Type</Text>
            <View style={styles.pickerRow}>
              {HOOK_TYPES.map((ht) => (
                <Pressable
                  key={ht}
                  style={[
                    styles.pickerOption,
                    hookType === ht && styles.pickerOptionActive,
                  ]}
                  onPress={() => setHookType(ht)}
                >
                  <Text
                    style={[
                      styles.pickerText,
                      hookType === ht && styles.pickerTextActive,
                    ]}
                  >
                    {ht.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>

            {hookType === "command" ? (
              <View style={styles.field}>
                <Text style={styles.formLabel}>Shell Command</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="e.g. bash scripts/alert.sh"
                  placeholderTextColor="#8899AA"
                  value={command}
                  onChangeText={setCommand}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            ) : (
              <View style={styles.field}>
                <Text style={styles.formLabel}>Webhook URL</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="https://api.slack.com/services/..."
                  placeholderTextColor="#8899AA"
                  value={url}
                  onChangeText={setUrl}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <Text style={styles.formLabel}>Headers JSON</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder='{"Content-Type": "application/json"}'
                  placeholderTextColor="#8899AA"
                  value={headersJson}
                  onChangeText={setHeadersJson}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            )}

            <Text style={styles.formLabel}>Timeout (seconds)</Text>
            <TextInput
              style={styles.formInput}
              placeholder="10"
              placeholderTextColor="#8899AA"
              value={timeout}
              onChangeText={setTimeoutSec}
              keyboardType="numeric"
            />

            <View style={styles.formButtons}>
              <Pressable style={styles.formAddBtn} onPress={handleAddHook}>
                <Text style={styles.formAddText}>Create</Text>
              </Pressable>
              <Pressable style={styles.formCancelBtn} onPress={() => setShowAddForm(false)}>
                <Text style={styles.formCancelText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable
            style={({ pressed }) => [styles.fab, pressed && styles.pressed]}
            onPress={() => setShowAddForm(true)}
          >
            <Text style={styles.fabIcon}>+</Text>
            <Text style={styles.fabText}>Add Custom Hook</Text>
          </Pressable>
        )}
      </ScrollView>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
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
  scroll: {
    paddingBottom: 16,
  },
  row: {
    backgroundColor: "#080F18",
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  rowTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  rowInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  trigger: {
    fontSize: 13,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "JetBrains Mono",
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeWebhook: {
    backgroundColor: "rgba(129, 236, 255, 0.15)",
  },
  badgeCommand: {
    backgroundColor: "rgba(255, 180, 80, 0.15)",
  },
  badgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#81ECFF",
    textTransform: "uppercase",
  },
  target: {
    fontSize: 11,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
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
    backgroundColor: "#8899AA",
  },
  toggleKnobOn: {
    backgroundColor: "#81ECFF",
    alignSelf: "flex-end",
  },
  deleteMiniBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(255, 80, 80, 0.12)",
    justifyContent: "center",
    alignItems: "center",
  },
  deleteMiniText: {
    color: "#FF5050",
    fontSize: 12,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.6,
  },
  empty: {
    alignItems: "center",
    paddingVertical: 32,
  },
  emptyText: {
    fontSize: 14,
    color: "#8899AA",
  },
  fab: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(129, 236, 255, 0.12)",
    borderRadius: 10,
    paddingVertical: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.25)",
    gap: 6,
  },
  fabIcon: {
    fontSize: 18,
    fontWeight: "700",
    color: "#81ECFF",
  },
  fabText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#81ECFF",
  },
  addForm: {
    backgroundColor: "#0F1A2E",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
    marginTop: 16,
    gap: 8,
  },
  formTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#81ECFF",
    textTransform: "uppercase",
    marginBottom: 8,
  },
  formLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: "#8899AA",
    textTransform: "uppercase",
    marginTop: 6,
  },
  pickerRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginVertical: 4,
  },
  pickerOption: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.1)",
    backgroundColor: "#080F18",
  },
  pickerOptionActive: {
    borderColor: "#81ECFF",
    backgroundColor: "rgba(129, 236, 255, 0.08)",
  },
  pickerText: {
    fontSize: 12,
    color: "#8899AA",
  },
  pickerTextActive: {
    color: "#81ECFF",
    fontWeight: "600",
  },
  field: {
    gap: 4,
  },
  formInput: {
    backgroundColor: "#080F18",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: "#E8EEFC",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    fontFamily: "JetBrains Mono",
    marginVertical: 4,
  },
  formButtons: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  formAddBtn: {
    flex: 1,
    backgroundColor: "#81ECFF",
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
  },
  formAddText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#080F18",
  },
  formCancelBtn: {
    flex: 1,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
  },
  formCancelText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#8899AA",
  },
  errorText: {
    color: "#FF716C",
    fontSize: 13,
    textAlign: "center",
    marginTop: 12,
  },
});
