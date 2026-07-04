import { useEffect, useState, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
  Image,
} from "react-native";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import { getAgentRuns, getAgentTaskPreview } from "@/services/api";
import type { Agent, RunRecord } from "@/types";

interface AgentDossierProps {
  agentId?: string;
  data?: Record<string, unknown>;
  onClose: () => void;
}

export default function AgentDossier({ agentId, data, onClose }: AgentDossierProps) {
  const agents = useAgentStore((s) => s.agents);
  const agentStates = useAgentStore((s) => s.agentStates);
  const openModal = useUiStore((s) => s.openModal);

  const resolvedAgentId = agentId || String(data?.id || "");
  const agent = agents.find((a) => a.id === resolvedAgentId);
  const state = agentStates.get(resolvedAgentId);

  const [loading, setLoading] = useState(false);
  const [runs, setRuns] = useState<RunRecord[]>([]);

  const terminalEndRef = useRef<ScrollView>(null);

  useEffect(() => {
    fetchRuns();
  }, [resolvedAgentId]);

  const fetchRuns = async () => {
    setLoading(true);
    try {
      const data = await getAgentRuns(resolvedAgentId, { limit: 30 });
      setRuns((data as any).items || []);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  };

  if (!agent) return null;

  const isActive = state?.active || false;
  const status = (state?.status || "Offline").toLowerCase();
  const color = agent.color || "#81ECFF";
  const avatarUrl = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${encodeURIComponent(
    agent.id
  )}&backgroundColor=0a1520&radius=4&size=80`;

  let statusLabel = "STANDBY";
  let badgeColor = "#FFD709";
  if (!isActive) {
    statusLabel = "OFFLINE";
    badgeColor = "#FF716C";
  } else if (status === "working" || status === "executing") {
    statusLabel = "WORKING";
    badgeColor = "#10B981";
  } else if (status === "blocked") {
    statusLabel = "BLOCKED";
    badgeColor = "#FF716C";
  }

  const isBlocked = status === "blocked";
  const tasksDone = (state?.history || []).length;

  const timelineEntries = (state?.logs || []).slice(-8).reverse();

  return (
    <View style={styles.container}>
      {/* HEADER: Avatar + Name + ID + Status */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Image source={{ uri: avatarUrl }} style={styles.avatar} />
          <View style={styles.headerInfo}>
            <Text style={styles.agentName}>{agent.id}</Text>
            <Text style={styles.agentUid}>IDENT_UID: {agent.id.slice(0, 3).toUpperCase()}-{agent.id.slice(-4).toUpperCase() || "ALPHA"}</Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: badgeColor + "18", borderColor: badgeColor }]}>
            <Text style={[styles.statusBadgeText, { color: badgeColor }]}>{statusLabel}</Text>
          </View>
        </View>
        <Pressable onPress={onClose} style={styles.closeBtn}>
          <Text style={styles.closeBtnText}>✕</Text>
        </Pressable>
      </View>

      {/* BODY: matches reference modal-body */}
      <View style={styles.body}>
        {/* STATS GRID */}
        <View style={styles.statsGrid}>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Tasks Completed</Text>
            <Text style={styles.statVal}>{tasksDone}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Current Status</Text>
            <Text style={[styles.statVal, { color: badgeColor }]}>{statusLabel}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Active Time</Text>
            <Text style={styles.statVal}>{state?.active ? "ACTIVE" : "OFFLINE"}</Text>
          </View>
        </View>

        {/* WARNING BANNER */}
        {isBlocked && (
          <View style={styles.warningBanner}>
            <Text style={styles.warningText}>
              ⚠ AGENT IS IN BLOCKED STATE — manual intervention may be required to resolve the current operation.
            </Text>
          </View>
        )}

        {/* TWO-COLUMN GRID */}
        <View style={styles.grid}>
          {/* LEFT: Timeline (260px fixed) */}
          <View style={styles.gridColLeft}>
            <View style={styles.sectionHeading}>
              <View style={styles.sectionHeadingLine} />
              <Text style={styles.sectionHeadingText}>OPERATION_LOG_SEQUENCE</Text>
            </View>
            <View style={styles.timelineWrap}>
              <ScrollView showsVerticalScrollIndicator={false}>
                <View style={[styles.timelineLine, { pointerEvents: "none" as any }]} />
                {timelineEntries.length === 0 ? (
                  <Text style={styles.emptyText}>No operation log entries recorded yet.</Text>
                ) : (
                  timelineEntries.map((entry, idx) => {
                    const isError = entry.toLowerCase().includes("error") || entry.toLowerCase().includes("fail");
                    return (
                      <View key={idx} style={styles.timelineItem}>
                        <View style={[styles.timelineDot, { backgroundColor: isError ? "#FF716C" : "#81ECFF" }]} />
                        <View style={styles.timelineContent}>
                          <Text style={[styles.timelineText, isError && { color: "#FF716C" }]} numberOfLines={2}>
                            {entry}
                          </Text>
                        </View>
                      </View>
                    );
                  })
                )}
              </ScrollView>
            </View>
          </View>

          {/* RIGHT: Terminal + Run History */}
          <View style={styles.gridColRight}>
            <View style={styles.sectionHeading}>
              <View style={styles.sectionHeadingLine} />
              <Text style={styles.sectionHeadingText}>LIVE_TERMINAL_FEED</Text>
            </View>
            <ScrollView
              ref={terminalEndRef}
              style={styles.terminal}
              contentContainerStyle={{ padding: 12 }}
              onContentSizeChange={() => terminalEndRef.current?.scrollToEnd({ animated: true })}
            >
              {(state?.logs || []).length === 0 ? (
                <Text style={styles.emptyText}>Waiting for log output...</Text>
              ) : (
                (state?.logs || []).slice(-15).map((line, idx) => {
                  let lineColor = "#A5ABB8";
                  if (line.toLowerCase().includes("error") || line.toLowerCase().includes("fail")) lineColor = "#FF716C";
                  else if (line.toLowerCase().includes("processing") || line.toLowerCase().includes("task")) lineColor = "#81ECFF";
                  else if (line.toLowerCase().includes("success") || line.toLowerCase().includes("completed")) lineColor = "#10B981";
                  return (
                    <Text key={idx} style={[styles.terminalLine, { color: lineColor }]}>
                      {line}
                    </Text>
                  );
                })
              )}
            </ScrollView>

            <View style={styles.runHistoryHeader}>
              <View style={styles.sectionHeading}>
                <View style={styles.sectionHeadingLine} />
                <Text style={styles.sectionHeadingText}>RUN_HISTORY</Text>
              </View>
              <Pressable style={styles.refreshBtn} onPress={fetchRuns}>
                <Text style={styles.refreshBtnText}>↻ REFRESH</Text>
              </Pressable>
            </View>
            <ScrollView style={styles.runHistoryList} showsVerticalScrollIndicator={false}>
              {loading ? (
                <ActivityIndicator size="small" color="#81ECFF" style={{ marginTop: 10 }} />
              ) : runs.length === 0 ? (
                <Text style={styles.emptyText}>No run history available.</Text>
              ) : (
                runs.slice(0, 10).map((r, idx) => {
                  const isSuccess = ["success", "completed"].includes(r.status?.toLowerCase());
                  const isFailed = ["failed", "error"].includes(r.status?.toLowerCase());
                  const rColor = isSuccess ? "#10B981" : isFailed ? "#FF716C" : "#FFD709";
                  return (
                    <View key={idx} style={styles.runItem}>
                      <View style={styles.runItemRow}>
                        <Text style={styles.runTaskId}>{r.task_identifier || "SYS_CYCLE"}</Text>
                        <Text style={[styles.runStatus, { color: rColor }]}>{r.status?.toUpperCase()}</Text>
                      </View>
                      {r.summary ? <Text style={styles.runSummary} numberOfLines={1}>{r.summary}</Text> : null}
                      <Text style={styles.runMeta}>
                        {r.started_at?.replace("T", " ").slice(0, 19)} · {r.duration_s || "—"}s
                      </Text>
                    </View>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </View>

      {/* FOOTER */}
      <View style={styles.footer}>
        <Pressable
          style={styles.actionsBtn}
          onPress={() => openModal("provider-test", { id: agentId })}
        >
          <Text style={styles.actionsBtnText}>ACTIONS ▾</Text>
        </Pressable>
        <Pressable style={styles.ghostBtn} onPress={onClose}>
          <Text style={styles.ghostBtnText}>CLOSE</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "rgba(8, 15, 24, 0.94)",
  },
  body: {
    flex: 1,
    padding: 32,
    overflow: "hidden",
    minHeight: 0,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 24,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(129, 236, 255, 0.07)",
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    flex: 1,
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 6,
    backgroundColor: "#0A1520",
  },
  headerInfo: {
    flex: 1,
  },
  agentName: {
    fontSize: 24,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "Space Grotesk",
    letterSpacing: -0.3,
    textTransform: "uppercase",
  },
  agentUid: {
    fontSize: 10,
    color: "rgba(129, 236, 255, 0.45)",
    fontFamily: "JetBrains Mono",
    marginTop: 4,
    textTransform: "uppercase",
    letterSpacing: 1.2,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1,
    marginLeft: 12,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    justifyContent: "center",
    alignItems: "center",
    flexShrink: 0,
  },
  closeBtnText: {
    color: "#8899AA",
    fontSize: 12,
  },
  statsGrid: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 24,
    flexShrink: 0,
  },
  statBox: {
    flex: 1,
    backgroundColor: "#0C141E",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.04)",
    padding: 16,
  },
  statLabel: {
    fontSize: 10,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
    textTransform: "uppercase",
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  statVal: {
    fontSize: 27,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "JetBrains Mono",
  },
  warningBanner: {
    padding: 12,
    backgroundColor: "rgba(244, 162, 97, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(244, 162, 97, 0.3)",
    marginBottom: 16,
    flexShrink: 0,
  },
  warningText: {
    fontSize: 11,
    color: "#F4A261",
    fontFamily: "JetBrains Mono",
    lineHeight: 16,
  },
  grid: {
    flex: 1,
    flexDirection: "row",
    gap: 28,
    minHeight: 0,
    overflow: "hidden",
  },
  gridColLeft: {
    width: 260,
    flexShrink: 0,
    display: "flex",
    flexDirection: "column",
    minHeight: 0,
    overflow: "hidden",
  },
  gridColRight: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    minHeight: 0,
    overflow: "hidden",
  },
  sectionHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 14,
    flexShrink: 0,
  },
  sectionHeadingLine: {
    width: 16,
    height: 1,
    backgroundColor: "rgba(129, 236, 255, 0.3)",
  },
  sectionHeadingText: {
    fontSize: 10,
    fontWeight: "700",
    color: "rgba(129, 236, 255, 0.4)",
    fontFamily: "JetBrains Mono",
    letterSpacing: 2,
    textTransform: "uppercase",
  },
  timelineWrap: {
    flex: 1,
    overflow: "hidden",
    minHeight: 0,
  },
  timelineLine: {
    position: "absolute",
    left: 11,
    top: 8,
    bottom: 0,
    width: 1,
    backgroundColor: "rgba(129, 236, 255, 0.15)",
  },
  timelineItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 12,
  },
  timelineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 4,
    flexShrink: 0,
    borderWidth: 2,
    borderColor: "rgba(8,15,24,0.94)",
  },
  timelineContent: {
    flex: 1,
  },
  timelineText: {
    fontSize: 10,
    fontFamily: "JetBrains Mono",
    color: "#A5ABB8",
    lineHeight: 14,
  },
  terminal: {
    flex: 1,
    maxHeight: 160,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.04)",
    marginBottom: 18,
  },
  terminalLine: {
    fontSize: 10,
    fontFamily: "JetBrains Mono",
    lineHeight: 15,
    marginBottom: 2,
  },
  runHistoryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexShrink: 0,
  },
  refreshBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  refreshBtnText: {
    fontSize: 9,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  runHistoryList: {
    flex: 1,
    maxHeight: 200,
    backgroundColor: "rgba(0, 0, 0, 0.2)",
    padding: 8,
  },
  runItem: {
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.03)",
  },
  runItemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  runTaskId: {
    fontSize: 9,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
    fontWeight: "600",
  },
  runStatus: {
    fontSize: 8,
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
  },
  runSummary: {
    fontSize: 8,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
    marginTop: 2,
  },
  runMeta: {
    fontSize: 8,
    color: "rgba(136, 153, 170, 0.4)",
    fontFamily: "JetBrains Mono",
    marginTop: 2,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 10,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.05)",
  },
  actionsBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.3)",
    borderRadius: 4,
  },
  actionsBtnText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
    letterSpacing: 0.8,
  },
  ghostBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  ghostBtnText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
    letterSpacing: 0.8,
  },
  emptyText: {
    fontSize: 10,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
    paddingVertical: 8,
    textAlign: "center",
  },
});
