import { useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  TextInput,
  useWindowDimensions,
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
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const agents = useAgentStore((s) => s.agents);
  const targetAgentId = String(data.id || data.agent_id || "");

  const [hooks, setHooks] = useState<Hook[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterAgent, setFilterAgent] = useState(targetAgentId);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Form
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [agentId, setAgentId] = useState(targetAgentId || (agents[0]?.id || ""));
  const [trigger, setTrigger] = useState<"pre" | "post" | "error" | "watch">("post");
  const [hookType, setHookType] = useState<"command" | "webhook">("webhook");
  const [command, setCommand] = useState("");
  const [url, setUrl] = useState("");
  const [headersJson, setHeadersJson] = useState("{}");
  const [timeoutSec, setTimeoutSec] = useState("30");
  const [abortOnFail, setAbortOnFail] = useState(false);

  const fetchHooks = async (agent?: string) => {
    try {
      const data = await getHooks(agent || undefined);
      setHooks(data || []);
    } catch {
      setError("Failed to fetch hooks");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHooks(filterAgent);
  }, [filterAgent]);

  const handleToggleEnabled = async (hook: Hook) => {
    try {
      await updateHook(hook.id, { enabled: !hook.enabled });
      await fetchHooks(filterAgent);
    } catch {
      setError("Failed to update hook");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteHook(id);
      if (expandedId === id) setExpandedId(null);
      await fetchHooks(filterAgent);
    } catch {
      setError("Failed to delete hook");
    }
  };

  const openForm = (hook?: Hook) => {
    if (hook) {
      setEditId(hook.id);
      setAgentId(hook.agent_id || "");
      setTrigger((hook.trigger as any) || "post");
      setHookType((hook.hook_type as any) || "command");
      setCommand(hook.command || "");
      setUrl(hook.url || "");
      setHeadersJson(hook.headers_json || "{}");
      setTimeoutSec(String(hook.timeout ?? 30));
      setAbortOnFail(hook.abort_on_fail || false);
    } else {
      setEditId(null);
      setAgentId(filterAgent || agents[0]?.id || "");
      setTrigger("post");
      setHookType("webhook");
      setCommand("");
      setUrl("");
      setHeadersJson("{}");
      setTimeoutSec("30");
      setAbortOnFail(false);
    }
    setShowForm(true);
    setError(null);
  };

  const handleSave = async () => {
    if (!agentId) { setError("Agent is required"); return; }
    if (hookType === "command" && !command.trim()) { setError("Command is required"); return; }
    if (hookType === "webhook" && !url.trim()) { setError("Webhook URL is required"); return; }

    const payload = {
      agent_id: agentId,
      trigger,
      hook_type: hookType,
      command: hookType === "command" ? command.trim() : "",
      url: hookType === "webhook" ? url.trim() : "",
      headers_json: hookType === "webhook" ? headersJson.trim() : "{}",
      timeout: parseInt(timeoutSec, 10) || 30,
      enabled: true,
      abort_on_fail: abortOnFail,
    };

    try {
      if (editId) {
        await updateHook(editId, payload);
      } else {
        await createHook(payload);
      }
      setShowForm(false);
      setEditId(null);
      await fetchHooks(filterAgent);
    } catch (err: any) {
      setError(err?.message || "Failed to save hook");
    }
  };

  if (loading && hooks.length === 0 && !showForm) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#81ECFF" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Filter row */}
      <View style={styles.filterRow}>
        {/* Agent selector */}
        <View style={styles.agentSelector}>
          <Text style={styles.filterLabel}>AGENT</Text>
          {isDesktop ? (
            <select
              style={styles.select as any}
              value={filterAgent}
              onChange={(e: any) => setFilterAgent(e.target.value)}
            >
              <option value="">All Agents</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>{a.id}</option>
              ))}
            </select>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}>
              <View style={styles.pillRow}>
                <Pressable
                  style={[styles.pill, filterAgent === "" && styles.pillActive]}
                  onPress={() => setFilterAgent("")}
                >
                  <Text style={[styles.pillText, filterAgent === "" && styles.pillTextActive]}>ALL</Text>
                </Pressable>
                {agents.map((a) => (
                  <Pressable
                    key={a.id}
                    style={[styles.pill, filterAgent === a.id && styles.pillActive]}
                    onPress={() => setFilterAgent(a.id)}
                  >
                    <Text style={[styles.pillText, filterAgent === a.id && styles.pillTextActive]}>{a.id}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
          )}
        </View>
        <Pressable style={styles.addBtn} onPress={() => openForm()}>
          <Text style={styles.addBtnText}>+ Add Hook</Text>
        </Pressable>
      </View>

      {/* Hook list */}
      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 16 }}>
        {hooks.length === 0 && !showForm && (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No hooks configured.</Text>
          </View>
        )}

        {hooks.map((hook) => {
          const isExpanded = expandedId === hook.id;
          const hType = hook.hook_type || "command";
          return (
            <View key={hook.id} style={styles.hookItem}>
              <Pressable
                style={styles.hookHeader}
                onPress={() => setExpandedId(isExpanded ? null : hook.id)}
              >
                <Text style={styles.hookId} numberOfLines={1}>{hook.id}</Text>
                <Text style={styles.hookAgent} numberOfLines={1}>{hook.agent_id || "—"}</Text>
                <View style={[styles.badge, (styles as any)[`badge_${hook.trigger}`] || styles.badge_pre]}>
                  <Text style={styles.badgeText}>{hook.trigger}</Text>
                </View>
                <View style={[styles.badge, hType === "webhook" ? styles.badgeWebhook : styles.badgeCommand]}>
                  <Text style={[styles.badgeText, { color: hType === "webhook" ? "#81ECFF" : "#FFB450" }]}>{hType}</Text>
                </View>
                <View style={[styles.dot, hook.enabled !== false && styles.dotOn]} />
                <Text style={styles.chevron}>{isExpanded ? "▾" : "▸"}</Text>
              </Pressable>

              {isExpanded && (
                <View style={styles.hookBody}>
                  <View style={styles.hookDetail}>
                    <Text style={styles.detailLabel}>Command / URL</Text>
                    <Text style={styles.detailValue} numberOfLines={2}>
                      {hook.command || hook.url || "—"}
                    </Text>
                  </View>
                  <View style={styles.hookDetailRow}>
                    <View style={styles.hookDetail}>
                      <Text style={styles.detailLabel}>Timeout</Text>
                      <Text style={styles.detailValue}>{hook.timeout ?? 30}s</Text>
                    </View>
                    <View style={styles.hookDetail}>
                      <Text style={styles.detailLabel}>Abort on fail</Text>
                      <Text style={styles.detailValue}>{hook.abort_on_fail ? "Yes" : "No"}</Text>
                    </View>
                  </View>
                  <View style={styles.hookActions}>
                    <Pressable
                      style={[styles.miniToggle, hook.enabled !== false && styles.miniToggleOn]}
                      onPress={() => handleToggleEnabled(hook)}
                    >
                      <View style={[styles.miniKnob, hook.enabled !== false && styles.miniKnobOn]} />
                    </Pressable>
                    <Pressable style={styles.hookActionBtn} onPress={() => openForm(hook)}>
                      <Text style={styles.hookActionBtnText}>EDIT</Text>
                    </Pressable>
                    <Pressable style={[styles.hookActionBtn, styles.hookActionBtnDanger]} onPress={() => handleDelete(hook.id)}>
                      <Text style={[styles.hookActionBtnText, { color: "#FF716C" }]}>DELETE</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          );
        })}

        {/* Hook form */}
        {showForm && (
          <View style={styles.form}>
            <Text style={styles.formTitle}>{editId ? "Edit Hook" : "Add Hook"}</Text>

            <Text style={styles.formLabel}>Agent</Text>
            <View style={styles.pillRow}>
              {agents.map((a) => (
                <Pressable
                  key={a.id}
                  style={[styles.pill, agentId === a.id && styles.pillActive]}
                  onPress={() => setAgentId(a.id)}
                >
                  <Text style={[styles.pillText, agentId === a.id && styles.pillTextActive]}>{a.id}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.formLabel}>Trigger</Text>
            <View style={styles.pillRow}>
              {TRIGGERS.map((t) => (
                <Pressable
                  key={t}
                  style={[styles.pill, trigger === t && styles.pillActive]}
                  onPress={() => setTrigger(t)}
                >
                  <Text style={[styles.pillText, trigger === t && styles.pillTextActive]}>{t.toUpperCase()}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.formLabel}>Hook Type</Text>
            <View style={styles.pillRow}>
              {HOOK_TYPES.map((ht) => (
                <Pressable
                  key={ht}
                  style={[styles.pill, hookType === ht && styles.pillActive]}
                  onPress={() => setHookType(ht)}
                >
                  <Text style={[styles.pillText, hookType === ht && styles.pillTextActive]}>{ht.toUpperCase()}</Text>
                </Pressable>
              ))}
            </View>

            {hookType === "command" ? (
              <View>
                <Text style={styles.formLabel}>Shell Command</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="bash scripts/alert.sh"
                  placeholderTextColor="#8899AA"
                  value={command}
                  onChangeText={setCommand}
                  autoCapitalize="none"
                />
              </View>
            ) : (
              <View>
                <Text style={styles.formLabel}>Webhook URL</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="https://hooks.example.com/..."
                  placeholderTextColor="#8899AA"
                  value={url}
                  onChangeText={setUrl}
                  autoCapitalize="none"
                />
                <Text style={styles.formLabel}>Headers JSON</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder='{"Content-Type": "application/json"}'
                  placeholderTextColor="#8899AA"
                  value={headersJson}
                  onChangeText={setHeadersJson}
                  autoCapitalize="none"
                />
              </View>
            )}

            <Text style={styles.formLabel}>Timeout (seconds)</Text>
            <TextInput
              style={styles.formInput}
              placeholder="30"
              placeholderTextColor="#8899AA"
              value={timeoutSec}
              onChangeText={setTimeoutSec}
              keyboardType="numeric"
            />

            <View style={styles.formToggleRow}>
              <Text style={styles.formLabel}>Abort on fail</Text>
              <Pressable
                style={[styles.toggleSwitch, abortOnFail && styles.toggleSwitchOn]}
                onPress={() => setAbortOnFail(!abortOnFail)}
              >
                <View style={[styles.toggleSwitchKnob, abortOnFail && styles.toggleSwitchKnobOn]} />
              </Pressable>
            </View>

            <View style={styles.formActions}>
              <Pressable style={styles.formSaveBtn} onPress={handleSave}>
                <Text style={styles.formSaveText}>{editId ? "Save" : "Create"}</Text>
              </Pressable>
              <Pressable style={styles.formCancelBtn} onPress={() => { setShowForm(false); setEditId(null); setError(null); }}>
                <Text style={styles.formCancelText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        )}
      </ScrollView>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { padding: 40, alignItems: "center", justifyContent: "center" },
  filterRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.06)" },
  filterLabel: { fontSize: 11, fontFamily: "JetBrains Mono", color: "#6F7682", marginRight: 6 },
  agentSelector: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  select: { backgroundColor: "#0A1622", borderWidth: 1, borderColor: "rgba(129,236,255,0.2)", color: "#E8EEFC", paddingHorizontal: 10, paddingVertical: 6, fontSize: 12, fontFamily: "JetBrains Mono", minWidth: 160, borderRadius: 4 },
  addBtn: { paddingHorizontal: 16, paddingVertical: 8, backgroundColor: "#81ECFF", borderWidth: 1, borderColor: "#81ECFF", borderRadius: 4 },
  addBtnText: { fontSize: 12, fontWeight: "700", color: "#080F18", fontFamily: "JetBrains Mono" },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginVertical: 6 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: "rgba(129,236,255,0.2)", backgroundColor: "#0A1622", borderRadius: 4 },
  pillActive: { borderColor: "#81ECFF", backgroundColor: "rgba(129,236,255,0.14)" },
  pillText: { fontSize: 11, color: "#8899AA", fontFamily: "JetBrains Mono" },
  pillTextActive: { color: "#81ECFF", fontWeight: "700" },
  empty: { alignItems: "center", paddingVertical: 32 },
  emptyText: { fontSize: 13, color: "#8899AA", fontFamily: "JetBrains Mono" },
  // Hook item
  hookItem: { borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.04)" },
  hookHeader: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  hookId: { fontSize: 12, fontWeight: "700", fontFamily: "JetBrains Mono", color: "#E8EEFC", flex: 1 },
  hookAgent: { fontSize: 11, fontFamily: "JetBrains Mono", color: "#6F7682", maxWidth: 120 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
  badge_pre: { backgroundColor: "rgba(129,236,255,0.12)" },
  badge_post: { backgroundColor: "rgba(16,185,129,0.12)" },
  badge_error: { backgroundColor: "rgba(255,113,108,0.12)" },
  badge_watch: { backgroundColor: "rgba(255,215,9,0.12)" },
  badgeWebhook: { backgroundColor: "rgba(129,236,255,0.08)" },
  badgeCommand: { backgroundColor: "rgba(255,180,80,0.08)" },
  badgeText: { fontSize: 9, fontWeight: "700", color: "#81ECFF", textTransform: "uppercase" },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#444" },
  dotOn: { backgroundColor: "#10B981" },
  chevron: { fontSize: 11, color: "#4A5568" },
  // Hook body
  hookBody: { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: "rgba(0,0,0,0.18)", gap: 8 },
  hookDetail: { gap: 3 },
  hookDetailRow: { flexDirection: "row", gap: 24 },
  detailLabel: { fontSize: 10, fontFamily: "JetBrains Mono", color: "#6F7682", textTransform: "uppercase", letterSpacing: 0.5 },
  detailValue: { fontSize: 12, fontFamily: "JetBrains Mono", color: "#A5ABB8" },
  hookActions: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6 },
  miniToggle: { width: 40, height: 22, borderRadius: 11, backgroundColor: "rgba(255,255,255,0.1)", justifyContent: "center", paddingHorizontal: 3 },
  miniToggleOn: { backgroundColor: "rgba(129,236,255,0.3)" },
  miniKnob: { width: 16, height: 16, borderRadius: 8, backgroundColor: "#8899AA" },
  miniKnobOn: { backgroundColor: "#81ECFF", alignSelf: "flex-end" },
  hookActionBtn: { paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: "rgba(129,236,255,0.2)", borderRadius: 4 },
  hookActionBtnDanger: { borderColor: "rgba(255,113,108,0.2)" },
  hookActionBtnText: { fontSize: 10, fontWeight: "700", color: "#81ECFF", fontFamily: "JetBrains Mono" },
  // Form
  form: { padding: 16, backgroundColor: "#0F1A2E", borderTopWidth: 1, borderTopColor: "rgba(129,236,255,0.12)", gap: 10 },
  formTitle: { fontSize: 13, fontWeight: "700", color: "#81ECFF", fontFamily: "JetBrains Mono", marginBottom: 6 },
  formLabel: { fontSize: 11, fontFamily: "JetBrains Mono", color: "#6F7682", textTransform: "uppercase", letterSpacing: 0.5 },
  formInput: { backgroundColor: "#080F18", borderWidth: 1, borderColor: "rgba(129,236,255,0.2)", color: "#E8EEFC", paddingHorizontal: 12, paddingVertical: 9, fontSize: 12, fontFamily: "JetBrains Mono", borderRadius: 4 },
  formToggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 6 },
  toggleSwitch: { width: 48, height: 26, borderRadius: 13, backgroundColor: "rgba(255,255,255,0.1)", justifyContent: "center", paddingHorizontal: 3 },
  toggleSwitchOn: { backgroundColor: "rgba(129,236,255,0.3)" },
  toggleSwitchKnob: { width: 20, height: 20, borderRadius: 10, backgroundColor: "#8899AA" },
  toggleSwitchKnobOn: { backgroundColor: "#81ECFF", alignSelf: "flex-end" },
  formActions: { flexDirection: "row", gap: 12, marginTop: 12 },
  formSaveBtn: { flex: 1, backgroundColor: "#81ECFF", paddingVertical: 11, alignItems: "center", borderRadius: 4 },
  formSaveText: { fontSize: 13, fontWeight: "700", color: "#080F18" },
  formCancelBtn: { flex: 1, backgroundColor: "rgba(255,255,255,0.06)", paddingVertical: 11, alignItems: "center", borderRadius: 4 },
  formCancelText: { fontSize: 13, fontWeight: "600", color: "#8899AA" },
  errorText: { color: "#FF716C", fontSize: 12, textAlign: "center", marginTop: 10, fontFamily: "JetBrains Mono", paddingHorizontal: 16 },
});
