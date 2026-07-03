import { useEffect, useState, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
  TextInput,
  Image,
} from "react-native";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import {
  postAgentAction,
  getAgentPrompt,
  setAgentPrompt,
  getAgentDocs,
  setAgentDocs,
  getAgentRuns,
  getAgentTaskPreview,
} from "@/services/api";
import StatusBadge from "@/components/shared/StatusBadge";
import type { Agent, AgentState, RunRecord } from "@/types";

interface AgentDossierProps {
  agentId?: string;
  data?: Record<string, unknown>;
  onClose: () => void;
}

type TabType = "details" | "logs" | "tasks" | "runs" | "prompt";

export default function AgentDossier({ agentId, data, onClose }: AgentDossierProps) {
  const agents = useAgentStore((s) => s.agents);
  const agentStates = useAgentStore((s) => s.agentStates);
  const openModal = useUiStore((s) => s.openModal);

  const resolvedAgentId = agentId || String(data?.id || "");
  const agent = agents.find((a) => a.id === resolvedAgentId);
  const state = agentStates.get(resolvedAgentId);

  const [activeTab, setActiveTab] = useState<TabType>("details");
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tab content states
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [tasksInfo, setTasksInfo] = useState<any>(null);
  const [promptData, setPromptData] = useState("");
  const [docsData, setDocsData] = useState("");
  const [savingPrompt, setSavingPrompt] = useState(false);

  const logsEndRef = useRef<ScrollView>(null);

  useEffect(() => {
    setError(null);
    if (activeTab === "runs") {
      fetchRuns();
    } else if (activeTab === "tasks") {
      fetchTasks();
    } else if (activeTab === "prompt") {
      fetchPromptAndDocs();
    }
  }, [activeTab, resolvedAgentId]);

  const fetchRuns = async () => {
    setLoading(true);
    try {
      const data = await getAgentRuns(resolvedAgentId, { limit: 30 });
      setRuns((data as any).items || []);
    } catch (err: any) {
      setError("Failed to fetch run records");
    } finally {
      setLoading(false);
    }
  };

  const fetchTasks = async () => {
    setLoading(true);
    try {
      const data = await getAgentTaskPreview(resolvedAgentId);
      setTasksInfo(data);
    } catch (err: any) {
      setError("Failed to fetch task queue preview");
    } finally {
      setLoading(false);
    }
  };

  const fetchPromptAndDocs = async () => {
    setLoading(true);
    try {
      const [p, d] = await Promise.all([
        getAgentPrompt(resolvedAgentId).catch(() => ({ prompt: "" })),
        getAgentDocs(resolvedAgentId).catch(() => ({ docs: "" })),
      ]);
      setPromptData(p.prompt || "");
      setDocsData(d.docs || "");
    } catch (err: any) {
      setError("Failed to fetch instructions");
    } finally {
      setLoading(false);
    }
  };

  const handleAction = async (action: string, extra?: Record<string, string>) => {
    setActionLoading(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = { action };
      if (extra) Object.assign(payload, extra);
      const res = await postAgentAction(resolvedAgentId, payload);
      if (res && (res as any).error) {
        throw new Error((res as any).error);
      }
    } catch (err: any) {
      setError(err?.message || `Failed to perform action: ${action}`);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteAgent = async () => {
    if (!confirm(`Delete agent "${resolvedAgentId}"? This cannot be undone.`)) return;
    setActionLoading(true);
    setError(null);
    try {
      const { deleteAgent } = await import("@/services/api");
      const res = await deleteAgent(resolvedAgentId);
      if (res && (res as any).error) {
        throw new Error((res as any).error);
      }
      onClose();
    } catch (err: any) {
      setError(err?.message || "Failed to delete agent");
    } finally {
      setActionLoading(false);
    }
  };

  const handleOpenTerminal = async () => {
    if (!agent) return;
    const dir = agent.runtime?.working_dir;
    if (!dir || dir === "." || dir === "") return;
    try {
      await fetch(`/api/terminal/open?dir=${encodeURIComponent(dir)}`);
    } catch (err: any) {
      setError(err?.message || "Failed to open terminal");
    }
  };

  const handleSavePromptAndDocs = async () => {
    setSavingPrompt(true);
    setError(null);
    try {
      await Promise.all([
        setAgentPrompt(resolvedAgentId, promptData),
        setAgentDocs(resolvedAgentId, docsData),
      ]);
    } catch (err: any) {
      setError("Failed to save instructions");
    } finally {
      setSavingPrompt(false);
    }
  };

  if (!agent) return null;

  const color = agent.color || "#81ECFF";
  const avatarUrl = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${encodeURIComponent(
    agent.id
  )}&backgroundColor=0a1520&radius=4&size=64`;

  return (
    <View style={[styles.panel, { borderLeftColor: color }]}>
      {/* Dossier Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Image source={{ uri: avatarUrl }} style={styles.avatar} />
          <View>
            <Text style={styles.title}>{agent.id}</Text>
            <Text style={styles.subtitle}>{agent.role || "Agent Node"}</Text>
          </View>
        </View>
        <Pressable onPress={onClose} style={styles.closeBtn}>
          <Text style={styles.closeBtnText}>✕</Text>
        </Pressable>
      </View>

      {/* Tabs list */}
      <View style={styles.tabsRow}>
        {(["details", "logs", "tasks", "runs", "prompt"] as TabType[]).map((tab) => (
          <Pressable
            key={tab}
            style={[styles.tabButton, activeTab === tab && styles.tabButtonActive]}
            onPress={() => setActiveTab(tab)}
          >
            <Text style={[styles.tabText, activeTab === tab && { color: "#81ECFF" }]}>
              {tab.toUpperCase()}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Tab Content area */}
      <View style={styles.content}>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        {activeTab === "details" && (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.tabScroll}>
            {/* Agent Properties Table */}
            <View style={styles.propSection}>
              <View style={styles.propRow}>
                <Text style={styles.propLabel}>Provider</Text>
                <Text style={styles.propVal}>{agent.provider}</Text>
              </View>
              <View style={styles.propRow}>
                <Text style={styles.propLabel}>Model</Text>
                <Text style={styles.propVal} numberOfLines={1}>{agent.model || "—"}</Text>
              </View>
              <View style={styles.propRow}>
                <Text style={styles.propLabel}>Working Dir</Text>
                <Text style={styles.propValMono} numberOfLines={1}>{agent.runtime?.working_dir || "."}</Text>
              </View>
              <View style={styles.propRow}>
                <Text style={styles.propLabel}>Launchd Mode</Text>
                <Text style={styles.propVal}>{agent.launchd?.mode || "daemon"}</Text>
              </View>
              <View style={styles.propRow}>
                <Text style={styles.propLabel}>Interval</Text>
                <Text style={styles.propVal}>{agent.start_interval_seconds || agent.launchd?.start_interval || "—"}s</Text>
              </View>
            </View>

            {/* Action Operations */}
            <Text style={styles.sectionTitle}>Process Operations</Text>
            <View style={styles.actionsWrap}>
              {actionLoading ? (
                <ActivityIndicator size="small" color="#81ECFF" style={{ padding: 10 }} />
              ) : (
                <>
                  <Pressable style={styles.actionBtn} onPress={() => handleAction("run_once")}>
                    <Text style={styles.actionBtnText}>⚡ Run Cycle Once</Text>
                  </Pressable>
                  <Pressable style={styles.actionBtn} onPress={() => handleAction("start")}>
                    <Text style={styles.actionBtnText}>▶ Start Daemon</Text>
                  </Pressable>
                  <Pressable style={styles.actionBtn} onPress={() => handleAction("stop")}>
                    <Text style={styles.actionBtnText}>■ Stop Daemon</Text>
                  </Pressable>
                  <Pressable style={styles.actionBtn} onPress={() => handleAction("restart")}>
                    <Text style={styles.actionBtnText}>↻ Restart Daemon</Text>
                  </Pressable>
                  <Pressable style={styles.secActionBtn} onPress={() => handleAction("install")}>
                    <Text style={styles.secActionBtnText}>📦 Install Daemon</Text>
                  </Pressable>
                  <Pressable style={styles.secActionBtn} onPress={() => handleAction("clear_agent_runtime")}>
                    <Text style={styles.secActionBtnText}>🗑 Clear Runtime</Text>
                  </Pressable>
                </>
              )}
            </View>

            {agent.runtime?.working_dir && agent.runtime.working_dir !== "." && agent.runtime.working_dir !== "" && (
              <>
                <Text style={styles.sectionTitle}>Desktop Tools</Text>
                <View style={styles.actionsWrap}>
                  <Pressable style={styles.secActionBtn} onPress={handleOpenTerminal}>
                    <Text style={styles.secActionBtnText}>💻 Open Terminal</Text>
                  </Pressable>
                </View>
              </>
            )}

            {/* Configuration Editing options */}
            <Text style={styles.sectionTitle}>Registry Operations</Text>
            <View style={styles.actionsWrap}>
              <Pressable style={styles.opBtn} onPress={() => openModal("edit-agent", { id: agentId })}>
                <Text style={styles.opBtnText}>⚙ Edit Agent Configuration</Text>
              </Pressable>
              <Pressable style={styles.opBtn} onPress={() => openModal("hooks", { id: agentId })}>
                <Text style={styles.opBtnText}>⚓ Webhooks & Command Hooks</Text>
              </Pressable>
              <Pressable style={styles.opBtn} onPress={() => openModal("prompt-editor", { id: agentId })}>
                <Text style={styles.opBtnText}>📝 Main Prompt Template</Text>
              </Pressable>
              <Pressable style={[styles.opBtn, { borderColor: "rgba(244, 162, 97, 0.3)" }]} onPress={() => openModal("provider-test", { id: agentId })}>
                <Text style={[styles.opBtnText, { color: "#F4A261" }]}>✔ Test Provider</Text>
              </Pressable>
            </View>

            {/* Advanced Actions */}
            <Text style={styles.sectionTitle}>Advanced</Text>
            <View style={styles.actionsWrap}>
              <Pressable style={styles.advBtn} onPress={() => handleAction("clear_cooldown")}>
                <Text style={styles.advBtnText}>🧊 Clear Cooldown</Text>
              </Pressable>
              <Pressable style={styles.advBtn} onPress={() => handleAction("uninstall")}>
                <Text style={styles.advBtnText}>🗑 Uninstall Daemon</Text>
              </Pressable>
              <Pressable style={styles.advBtn} onPress={() => openModal("task-preview", { id: agentId })}>
                <Text style={styles.advBtnText}>👁 Preview Tasks</Text>
              </Pressable>
              <Pressable style={styles.dangerBtn} onPress={handleDeleteAgent}>
                <Text style={styles.dangerBtnText}>✕ Delete Agent</Text>
              </Pressable>
            </View>
          </ScrollView>
        )}

        {activeTab === "logs" && (
          <View style={{ flex: 1 }}>
            <ScrollView
              ref={logsEndRef}
              style={styles.terminal}
              contentContainerStyle={{ padding: 8 }}
              onContentSizeChange={() => logsEndRef.current?.scrollToEnd({ animated: true })}
            >
              {(state?.logs || []).map((l, index) => {
                let colorVal = "#A5ABB8";
                if (l.toLowerCase().includes("error") || l.toLowerCase().includes("fail")) {
                  colorVal = "#FF716C";
                } else if (l.toLowerCase().includes("processing") || l.toLowerCase().includes("task")) {
                  colorVal = "#81ECFF";
                }
                return (
                  <Text key={index} style={[styles.terminalLine, { color: colorVal }]}>
                    {l}
                  </Text>
                );
              })}
              {(state?.logs || []).length === 0 && (
                <Text style={styles.emptyTerminal}>No log logs collected yet.</Text>
              )}
            </ScrollView>
          </View>
        )}

        {activeTab === "tasks" && (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.tabScroll}>
            {loading ? (
              <ActivityIndicator size="small" color="#81ECFF" />
            ) : tasksInfo ? (
              <View style={styles.tasksList}>
                <Text style={styles.tasksSummary}>
                  Source: {String(tasksInfo.source || "").toUpperCase()}
                </Text>
                {tasksInfo.source === "local" ? (
                  Object.entries(tasksInfo.buckets || {}).map(([bucketName, items]: [string, any]) => (
                    <View key={bucketName} style={styles.bucketSection}>
                      <Text style={styles.bucketTitle}>{bucketName.toUpperCase()}</Text>
                      {items.map((item: any, idx: number) => (
                        <View key={idx} style={styles.taskCard}>
                          <Text style={styles.taskTitle}>{item.title}</Text>
                          <Text style={styles.taskMeta}>File: {item.id}.md</Text>
                        </View>
                      ))}
                      {items.length === 0 && (
                        <Text style={styles.emptyTasks}>No tasks in this bucket</Text>
                      )}
                    </View>
                  ))
                ) : (
                  (tasksInfo.items || []).map((item: any, idx: number) => (
                    <View key={idx} style={styles.taskCard}>
                      <View style={styles.row}>
                        <Text style={styles.taskTitle}>{item.identifier} · {item.title}</Text>
                        <Text style={[styles.taskState, { color: item.state === "open" ? "#10B981" : "#FF716C" }]}>
                          {item.state}
                        </Text>
                      </View>
                      {item.description_preview ? (
                        <Text style={styles.taskDesc}>{item.description_preview}</Text>
                      ) : null}
                    </View>
                  ))
                )}
                {(!tasksInfo.items && !tasksInfo.buckets) ||
                (tasksInfo.items && tasksInfo.items.length === 0) ? (
                  <Text style={styles.empty}>No active tasks found in source queue.</Text>
                ) : null}
              </View>
            ) : (
              <Text style={styles.empty}>No tasks fetched.</Text>
            )}
          </ScrollView>
        )}

        {activeTab === "runs" && (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.tabScroll}>
            {loading ? (
              <ActivityIndicator size="small" color="#81ECFF" />
            ) : (
              <View style={styles.runsList}>
                {runs.map((r, index) => {
                  const isSuccess = ["success", "completed"].includes(r.status?.toLowerCase());
                  const isBlocked = ["blocked"].includes(r.status?.toLowerCase());
                  const statusColor = isSuccess ? "#10B981" : isBlocked ? "#FFD709" : "#FF716C";
                  return (
                    <View key={index} style={styles.runCard}>
                      <View style={styles.row}>
                        <Text style={styles.runId}>{r.task_identifier || "SYS_CYCLE"}</Text>
                        <Text style={[styles.runStatus, { color: statusColor }]}>
                          {r.status?.toUpperCase()}
                        </Text>
                      </View>
                      {r.summary ? <Text style={styles.runSummary}>{r.summary}</Text> : null}
                      <View style={styles.runFooter}>
                        <Text style={styles.runTime}>{r.started_at?.replace("T", " ").slice(0, 19)}</Text>
                        <Text style={styles.runDuration}>{r.duration_s}s</Text>
                      </View>
                    </View>
                  );
                })}
                {runs.length === 0 && (
                  <Text style={styles.empty}>No run records logged in database yet.</Text>
                )}
              </View>
            )}
          </ScrollView>
        )}

        {activeTab === "prompt" && (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.tabScroll}>
            {loading ? (
              <ActivityIndicator size="small" color="#81ECFF" />
            ) : (
              <View style={styles.promptForm}>
                <Text style={styles.fieldLabel}>System Prompt Instructions</Text>
                <TextInput
                  style={styles.promptArea}
                  value={promptData}
                  onChangeText={setPromptData}
                  multiline
                  textAlignVertical="top"
                  placeholder="Enter system prompt instructions..."
                  placeholderTextColor="#8899AA"
                  autoCapitalize="sentences"
                  autoCorrect={false}
                />

                <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Agent Documentation / ADRs</Text>
                <TextInput
                  style={styles.promptArea}
                  value={docsData}
                  onChangeText={setDocsData}
                  multiline
                  textAlignVertical="top"
                  placeholder="Enter documentation ADR details..."
                  placeholderTextColor="#8899AA"
                  autoCapitalize="sentences"
                  autoCorrect={false}
                />

                <Pressable
                  style={({ pressed }) => [
                    styles.submitBtn,
                    pressed && { opacity: 0.85 },
                    savingPrompt && { opacity: 0.8 },
                  ]}
                  onPress={handleSavePromptAndDocs}
                  disabled={savingPrompt}
                >
                  {savingPrompt ? (
                    <ActivityIndicator size="small" color="#080F18" />
                  ) : (
                    <Text style={styles.submitText}>Save Prompts & Docs</Text>
                  )}
                </Pressable>
              </View>
            )}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    flex: 1,
    backgroundColor: "#0F1A2E",
    borderLeftWidth: 3,
    height: "100%",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 8,
    backgroundColor: "#0A1520",
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "JetBrains Mono",
  },
  subtitle: {
    fontSize: 11,
    color: "#8899AA",
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    justifyContent: "center",
    alignItems: "center",
  },
  closeBtnText: {
    color: "#8899AA",
    fontSize: 12,
  },
  tabsRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
    backgroundColor: "#0C141E",
  },
  tabButton: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabButtonActive: {
    borderBottomColor: "#81ECFF",
  },
  tabText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#8899AA",
  },
  content: {
    flex: 1,
    padding: 14,
  },
  tabScroll: {
    paddingBottom: 24,
  },
  propSection: {
    backgroundColor: "#080F18",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    paddingVertical: 6,
    marginBottom: 16,
  },
  propRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.04)",
  },
  propLabel: {
    fontSize: 12,
    color: "#8899AA",
  },
  propVal: {
    fontSize: 12,
    color: "#E8EEFC",
    fontWeight: "600",
  },
  propValMono: {
    fontSize: 11,
    color: "#E8EEFC",
    fontFamily: "JetBrains Mono",
    maxWidth: "60%",
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#81ECFF",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 10,
    marginTop: 8,
  },
  actionsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 16,
  },
  actionBtn: {
    flex: 1,
    minWidth: 120,
    backgroundColor: "rgba(129, 236, 255, 0.1)",
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.25)",
  },
  actionBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#81ECFF",
  },
  secActionBtn: {
    flex: 1,
    minWidth: 120,
    backgroundColor: "rgba(136, 153, 170, 0.08)",
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(136, 153, 170, 0.2)",
  },
  secActionBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#8899AA",
  },
  advBtn: {
    flex: 1,
    minWidth: 120,
    backgroundColor: "rgba(244, 162, 97, 0.06)",
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(244, 162, 97, 0.15)",
  },
  advBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#F4A261",
  },
  dangerBtn: {
    flex: 1,
    minWidth: 120,
    backgroundColor: "rgba(255, 107, 107, 0.08)",
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 107, 107, 0.2)",
  },
  dangerBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#FF6B6B",
  },
  opBtn: {
    width: "100%",
    backgroundColor: "rgba(255, 255, 255, 0.03)",
    borderRadius: 8,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  opBtnText: {
    fontSize: 12,
    color: "#C8D0DC",
    fontWeight: "500",
  },
  terminal: {
    flex: 1,
    backgroundColor: "#020810",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  terminalLine: {
    fontSize: 11,
    fontFamily: "JetBrains Mono",
    lineHeight: 16,
    marginBottom: 4,
  },
  emptyTerminal: {
    fontSize: 12,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
    textAlign: "center",
    marginTop: 40,
  },
  tasksList: {
    gap: 10,
  },
  tasksSummary: {
    fontSize: 11,
    fontWeight: "700",
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
    marginBottom: 6,
  },
  bucketSection: {
    gap: 6,
    marginBottom: 10,
  },
  bucketTitle: {
    fontSize: 10,
    color: "#81ECFF",
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
  },
  taskCard: {
    backgroundColor: "#080F18",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.05)",
    gap: 4,
  },
  taskTitle: {
    fontSize: 12,
    color: "#E8EEFC",
    fontWeight: "600",
    fontFamily: "JetBrains Mono",
  },
  taskMeta: {
    fontSize: 10,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
  },
  taskState: {
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
  },
  taskDesc: {
    fontSize: 11,
    color: "#8899AA",
    lineHeight: 15,
  },
  emptyTasks: {
    fontSize: 11,
    color: "rgba(136, 153, 170, 0.5)",
    fontFamily: "JetBrains Mono",
    paddingLeft: 8,
  },
  runsList: {
    gap: 8,
  },
  runCard: {
    backgroundColor: "#080F18",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.05)",
    gap: 6,
  },
  runId: {
    fontSize: 12,
    color: "#81ECFF",
    fontWeight: "600",
    fontFamily: "JetBrains Mono",
  },
  runStatus: {
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
  },
  runSummary: {
    fontSize: 11,
    color: "#8899AA",
    lineHeight: 15,
  },
  runFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 2,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.03)",
    paddingTop: 4,
  },
  runTime: {
    fontSize: 10,
    color: "rgba(136, 153, 170, 0.4)",
    fontFamily: "JetBrains Mono",
  },
  runDuration: {
    fontSize: 10,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
  },
  promptForm: {
    gap: 12,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#8899AA",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  promptArea: {
    backgroundColor: "#080F18",
    borderRadius: 8,
    padding: 12,
    fontSize: 12,
    color: "#E8EEFC",
    minHeight: 140,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    fontFamily: "JetBrains Mono",
    lineHeight: 18,
  },
  submitBtn: {
    backgroundColor: "#81ECFF",
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 10,
  },
  submitText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#080F18",
  },
  empty: {
    fontSize: 12,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
    textAlign: "center",
    paddingVertical: 20,
  },
  errorText: {
    color: "#FF716C",
    fontSize: 13,
    textAlign: "center",
    marginBottom: 10,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
});
