import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import { deleteAgent, getAgentRuns, getAgentStates, getAgents, postAgentAction } from "@/services/api";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import type { RunRecord } from "@/types";
import { ModalType } from "@/types";

/* ─── tiny SVG icons ─── */
function EditIcon({ color = Color.bg }: { color?: string } = {}) {
  return (
    <Svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
      <Path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
    </Svg>
  );
}
function RebootIcon({ color = Color.textTertiary }: { color?: string } = {}) {
  return (
    <Svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
      <Path d="M4 4v5h5M20 20v-5h-5M20 9A9 9 0 004.93 4.93M4 15a9 9 0 0015.07 4.07" strokeLinecap="round" />
    </Svg>
  );
}
function InstallIcon({ color = Color.textTertiary }: { color?: string } = {}) {
  return (
    <Svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
      <Path d="M12 3v12m0 0l4-4m-4 4l-4-4M4 21h16" strokeLinecap="round" />
    </Svg>
  );
}
function PlayIcon({ color = Color.textSecondary }: { color?: string } = {}) {
  return (
    <Svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
      <Path d="M5 3l14 9-14 9V3z" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
function StopIcon({ color = Color.textSecondary }: { color?: string } = {}) {
  return (
    <Svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
      <Rect x={6} y={6} width={12} height={12} />
    </Svg>
  );
}
function TrashIcon({ color = Color.error }: { color?: string } = {}) {
  return (
    <Svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
      <Path d="M3 6h18M8 6V4h8v2m-1 0v14H9V6" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
function CheckIcon({ color = Color.warning }: { color?: string } = {}) {
  return (
    <Svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
      <Path d="M5 12l5 5L20 7" strokeLinecap="round" />
    </Svg>
  );
}
function EyeIcon({ color = Color.textSecondary }: { color?: string } = {}) {
  return (
    <Svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
      <Path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      <Path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
    </Svg>
  );
}

interface AgentDossierProps {
  agentId?: string;
  data?: Record<string, unknown>;
  onClose: () => void;
}

type ActionKey = "restart" | "install" | "run_once" | "clear_cooldown" | "stop" | "uninstall" | "clear_agent_runtime";

export default function AgentDossier({ agentId, data, onClose }: AgentDossierProps) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 992;
  const agents = useAgentStore((s) => s.agents);
  const agentStates = useAgentStore((s) => s.agentStates);
  const openModal = useUiStore((s) => s.openModal);

  const resolvedAgentId = agentId || String(data?.id || "");
  const agent = agents.find((a) => a.id === resolvedAgentId);
  const state = agentStates.get(resolvedAgentId);

  const [loading, setLoading] = useState(false);
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [actionStates, setActionStates] = useState<Record<string, "idle" | "loading" | "done" | "err">>({});
  const [showMoreActions, setShowMoreActions] = useState(false);
  const terminalRef = useRef<ScrollView>(null);

  const fetchRuns = useCallback(async () => {
    setLoading(true);
    try {
      // getAgentRuns already unwraps .items internally
      const items = await getAgentRuns(resolvedAgentId, { limit: 30 });
      setRuns(Array.isArray(items) ? items : []);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [resolvedAgentId]);

  useEffect(() => {
    fetchRuns();
  }, [fetchRuns]);

  const doAction = useCallback(
    async (action: ActionKey, taskId?: string) => {
      setActionStates((prev) => ({ ...prev, [action]: "loading" }));
      try {
        const payload: Record<string, unknown> = { action };
        if (taskId) payload.task_id = taskId;
        await postAgentAction(resolvedAgentId, payload);
        setActionStates((prev) => ({ ...prev, [action]: "done" }));
        setTimeout(() => setActionStates((prev) => ({ ...prev, [action]: "idle" })), 1200);
        // Refresh agent states after action so UI updates immediately
        try {
          const [updatedAgents, updatedStates] = await Promise.all([getAgents(), getAgentStates().catch(() => [])]);
          const { setAgents, setAgentStates } = useAgentStore.getState();
          setAgents(updatedAgents);
          setAgentStates(updatedStates);
        } catch {}
      } catch {
        setActionStates((prev) => ({ ...prev, [action]: "err" }));
        setTimeout(() => setActionStates((prev) => ({ ...prev, [action]: "idle" })), 2000);
      }
    },
    [resolvedAgentId],
  );

  const doDelete = useCallback(async () => {
    setActionStates((prev) => ({ ...prev, delete: "loading" }));
    try {
      await deleteAgent(resolvedAgentId);
      setActionStates((prev) => ({ ...prev, delete: "done" }));
      setTimeout(onClose, 600);
    } catch {
      setActionStates((prev) => ({ ...prev, delete: "err" }));
      setTimeout(() => setActionStates((prev) => ({ ...prev, delete: "idle" })), 2000);
    }
  }, [resolvedAgentId, onClose]);

  const btnLabel = (key: string, label: string) => {
    const st = actionStates[key];
    if (st === "loading") return t("agentDossier.btnLoading");
    if (st === "done") return t("agentDossier.btnDone");
    if (st === "err") return t("agentDossier.btnErr");
    return label;
  };

  if (!agent) return null;

  const isActive = state?.active || false;
  const status = (state?.status || "Offline").toLowerCase();
  const avatarUrl = `https://api.dicebear.com/9.x/bottts-neutral/png?seed=${encodeURIComponent(agent.id)}&backgroundColor=0a1520&radius=4&size=80`;

  let statusLabel: string;
  let badgeColor: string = Color.warning;
  if (!isActive) {
    statusLabel = t("agentDossier.statusOffline");
    badgeColor = Color.textSecondary;
  } else if (status === "working" || status === "executing") {
    statusLabel = t("agentDossier.statusWorking");
    badgeColor = Color.success;
  } else if (status === "blocked") {
    statusLabel = t("agentDossier.statusBlocked");
    badgeColor = Color.error;
  } else if (isActive) {
    statusLabel = t("agentDossier.statusActive");
    badgeColor = Color.accent;
  } else {
    statusLabel = t("agentDossier.statusStandby");
  }

  const isBlocked = status === "blocked";
  const tasksDone = (state?.history || []).length;
  const taskHeader = state?.task_id ? ` · ${state.task_id}` : "";
  const uidStr = `IDENT_UID: ${resolvedAgentId.replace(/-/g, "").slice(0, 10).toUpperCase()}-SYS-V6${state?.task_id ? ` · ${state.task_id}` : ""}${state?.task ? ` · ${String(state.task).slice(0, 80)}` : ""}`;

  const logs = state?.logs || [];
  const timelineEntries = (state?.history || []).slice(-10).reverse();

  return (
    <View style={styles.container} testID="agent-dossier-root">
      {/* ── HEADER ── */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Image source={{ uri: avatarUrl }} style={styles.avatar} />
          <View style={styles.headerInfo}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <Text style={styles.agentName} numberOfLines={1}>
                {agent.id}
                {taskHeader}
              </Text>
              <View style={[styles.statusBadge, { backgroundColor: `${badgeColor}22`, borderColor: badgeColor }]}>
                <View style={[styles.statusDot, { backgroundColor: isActive ? badgeColor : "#4A5568" }]} />
                <Text style={[styles.statusBadgeText, { color: badgeColor }]}>{statusLabel}</Text>
              </View>
            </View>
            <Text style={styles.agentUid} numberOfLines={1}>
              {uidStr}
            </Text>
          </View>
        </View>
        <Pressable onPress={onClose} style={styles.closeBtn} hitSlop={8} testID="agent-dossier-close-button">
          <Text style={styles.closeBtnText}>✕</Text>
        </Pressable>
      </View>

      {/* ── BODY ── */}
      <View style={[styles.body, !isDesktop && styles.bodyMobile]}>
        {/* STATS GRID */}
        <View style={[styles.statsGrid, !isDesktop && styles.statsGridMobile]}>
          <View style={styles.statBox}>
            <Text style={styles.statBg}>✓</Text>
            <Text style={styles.statLabel}>{t("agentDossier.tasksCompleted")}</Text>
            <Text style={styles.statVal}>{tasksDone}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statBg}>◎</Text>
            <Text style={styles.statLabel}>{t("agentDossier.currentStatus")}</Text>
            <Text style={[styles.statVal, { color: badgeColor }]}>{statusLabel}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statBg}>⚡</Text>
            <Text style={styles.statLabel}>{t("agentDossier.nodeState")}</Text>
            <Text style={[styles.statVal, { color: isActive ? Color.accent : Color.warning }]}>
              {isActive ? t("agentDossier.nodeActive") : t("agentDossier.nodeHalted")}
            </Text>
          </View>
        </View>

        {/* WARNING BANNER */}
        {isBlocked && (
          <View style={styles.warningBanner}>
            <Text style={styles.warningText}>{t("agentDossier.blockedWarning")}</Text>
          </View>
        )}

        {/* TWO-COLUMN GRID (desktop) / stacked (mobile) */}
        <View style={[styles.grid, !isDesktop && { flexDirection: "column" }, !isDesktop && styles.gridMobile]}>
          {/* LEFT: Operation Timeline */}
          <View style={[styles.gridColLeft, !isDesktop && { width: "100%", flex: 1.2, minHeight: 120 }]}>
            <View style={styles.sectionHeading}>
              <View style={styles.sectionLine} />
              <Text style={styles.sectionHeadingText}>{t("agentDossier.operationLogSequence")}</Text>
            </View>
            <View style={styles.timelineWrap}>
              <ScrollView contentContainerStyle={{ flexDirection: "column" }} showsVerticalScrollIndicator={false}>
                <View style={styles.timelineRail} />
                {timelineEntries.length === 0 ? (
                  <Text style={styles.emptyText}>{t("agentDossier.noLogEntries")}</Text>
                ) : (
                  timelineEntries.map((entry, idx) => {
                    const isErr =
                      (entry as string).toLowerCase().includes("error") ||
                      (entry as string).toLowerCase().includes("fail");
                    const isInProgress = entry === state?.task_id;
                    const key = `${idx}-${entry}`;
                    return (
                      <View key={key} style={styles.tlItem}>
                        <View
                          style={[
                            styles.tlDot,
                            {
                              backgroundColor: isInProgress ? Color.warning : isErr ? Color.error : Color.accent,
                            },
                          ]}
                        />
                        <View style={styles.tlCard}>
                          <Text style={styles.tlId} numberOfLines={1}>
                            {entry as string}
                          </Text>
                          <View style={styles.tlStatusRow}>
                            <View
                              style={[
                                styles.tlDotSmall,
                                { backgroundColor: isInProgress ? Color.warning : Color.accent },
                              ]}
                            />
                            <Text
                              style={[
                                styles.tlStatusText,
                                { color: isInProgress ? Color.warning : isErr ? Color.error : Color.accent },
                              ]}
                            >
                              {isInProgress
                                ? t("agentDossier.inProgress")
                                : isErr
                                  ? t("agentDossier.error")
                                  : t("agentDossier.completed")}
                            </Text>
                          </View>
                        </View>
                      </View>
                    );
                  })
                )}
              </ScrollView>
            </View>
          </View>

          {/* RIGHT: Terminal + Run History */}
          <View style={[styles.gridColRight, !isDesktop && { flex: 1.8, minHeight: 180 }]}>
            <View style={styles.sectionHeading}>
              <View style={styles.sectionLine} />
              <Text style={styles.sectionHeadingText}>{t("agentDossier.liveTerminalFeed")}</Text>
            </View>
            <ScrollView
              ref={terminalRef}
              style={[styles.terminal, !isDesktop && { flex: 1, maxHeight: undefined, marginBottom: 8 }]}
              contentContainerStyle={{ padding: 12 }}
              onContentSizeChange={() => terminalRef.current?.scrollToEnd({ animated: true })}
            >
              {logs.length === 0 ? (
                <Text style={styles.emptyText}>{t("agentDossier.waitingLogOutput")}</Text>
              ) : (
                logs.slice(-20).map((line, idx) => {
                  const msg = String(line);
                  let col: string = Color.textTertiary;
                  let label = t("agentDossier.labelLog");
                  if (msg.toLowerCase().includes("error") || msg.toLowerCase().includes("fail")) {
                    col = Color.error;
                    label = t("agentDossier.labelWarn");
                  } else if (msg.toLowerCase().includes("processing") || msg.toLowerCase().includes("task")) {
                    col = Color.accent;
                    label = t("agentDossier.labelTask");
                  } else if (msg.toLowerCase().includes("complet") || msg.toLowerCase().includes("success")) {
                    col = Color.success;
                    label = t("agentDossier.labelOk");
                  }

                  const key = `${idx}-${msg}`;
                  return (
                    <View key={key} style={styles.termLine}>
                      <Text style={styles.termTs}>{t("agentDossier.sysTag")}</Text>
                      <Text style={[styles.termLabel, { color: col }]}>{label}:</Text>
                      <Text style={styles.termMsg} numberOfLines={2}>
                        {msg}
                      </Text>
                    </View>
                  );
                })
              )}
              <View style={{ paddingTop: 6 }}>
                <Text style={{ color: Color.accent, fontSize: font.xs, fontFamily: FontFamily.mono }}>_</Text>
              </View>
            </ScrollView>

            {/* Run History */}
            <View style={styles.runHistHead}>
              <View style={styles.sectionHeading}>
                <View style={styles.sectionLine} />
                <Text style={styles.sectionHeadingText}>{t("agentDossier.runHistory")}</Text>
              </View>
              <Pressable style={styles.refreshBtn} onPress={fetchRuns} testID="agent-dossier-refresh-history-button">
                <Text style={styles.refreshBtnText}>{t("agentDossier.refresh")}</Text>
              </Pressable>
            </View>
            <ScrollView
              style={[styles.runHistList, !isDesktop && { flex: 1, maxHeight: undefined }]}
              showsVerticalScrollIndicator={false}
            >
              {loading ? (
                <ActivityIndicator size="small" color={Color.accent} style={{ marginVertical: 10 }} />
              ) : runs.length === 0 ? (
                <Text style={styles.emptyText}>{t("agentDossier.noRunHistory")}</Text>
              ) : (
                runs.slice(0, 10).map((r, idx) => {
                  const isOk = ["success", "completed"].includes((r.status || "").toLowerCase());
                  const isBad = ["failed", "error"].includes((r.status || "").toLowerCase());
                  const rCol = isOk ? Color.success : isBad ? Color.error : Color.warning;
                  const dur = r.duration_s != null ? `${r.duration_s}s` : "—";
                  const ts = r.started_at?.replace("T", " ").slice(0, 19) || "";
                  const key = `${idx}-${ts}`;
                  return (
                    <View key={key} style={styles.runItem}>
                      <View style={styles.runItemRow}>
                        <Text style={[styles.runStatus, { color: rCol }]}>{(r.status || "").toUpperCase()}</Text>
                        <Text style={styles.runTaskId} numberOfLines={1}>
                          {r.task_identifier || t("agentDossier.sysCycle")}
                        </Text>
                        <Text style={styles.runDur}>{dur}</Text>
                      </View>
                      {r.summary ? (
                        <Text style={styles.runSummary} numberOfLines={1}>
                          {r.summary}
                        </Text>
                      ) : null}
                      {ts ? <Text style={styles.runMeta}>{ts}</Text> : null}
                    </View>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </View>

      {/* ── FOOTER ── */}
      <View style={styles.footer}>
        <View
          style={[
            styles.footerInner,
            !isDesktop && { paddingVertical: 6, paddingHorizontal: 8, flexWrap: "wrap", gap: 6 },
          ]}
        >
          {/* Primary actions */}
          <View style={[styles.footerPrimary, !isDesktop && { gap: 4 }]}>
            <Pressable
              style={({ pressed }) => [
                styles.btnPrimary,
                pressed && styles.btnPrimaryPressed,
                !isDesktop && styles.btnCompact,
              ]}
              onPress={() => {
                openModal(ModalType.EditAgent, { id: resolvedAgentId });
              }}
              testID="agent-dossier-edit-button"
            >
              <EditIcon color={Color.bg} />
              <Text style={styles.btnPrimaryText}>{t("agentDossier.edit")}</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.btnDefault,
                pressed && styles.btnDefaultPressed,
                !isDesktop && styles.btnCompact,
              ]}
              disabled={actionStates.restart === "loading"}
              onPress={() => doAction("restart")}
              testID="agent-dossier-reboot-button"
            >
              <RebootIcon color={Color.textTertiary} />
              <Text style={styles.btnDefaultText}>{btnLabel("restart", "REBOOT")}</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.btnDefault,
                pressed && styles.btnDefaultPressed,
                !isDesktop && styles.btnCompact,
              ]}
              disabled={actionStates.install === "loading"}
              onPress={() => doAction("install")}
              testID="agent-dossier-install-button"
            >
              <InstallIcon color={Color.textTertiary} />
              <Text style={styles.btnDefaultText}>{btnLabel("install", "INSTALL")}</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.btnDefault,
                pressed && styles.btnDefaultPressed,
                !isDesktop && styles.btnCompact,
              ]}
              disabled={actionStates.clear_agent_runtime === "loading"}
              onPress={() => doAction("clear_agent_runtime")}
              testID="agent-dossier-clear-runtime-button"
            >
              <TrashIcon color={Color.textTertiary} />
              <Text style={styles.btnDefaultText}>{btnLabel("clear_agent_runtime", "CLR RUNTIME")}</Text>
            </Pressable>
          </View>

          {/* MORE + CLOSE */}
          <View style={[styles.footerSecondary, !isDesktop && { gap: 4 }]}>
            <Pressable
              style={({ pressed }) => [
                styles.btnDefault,
                pressed && styles.btnDefaultPressed,
                !isDesktop && styles.btnCompact,
              ]}
              onPress={() => setShowMoreActions((v) => !v)}
              testID="agent-dossier-more-actions-toggle-button"
            >
              <Text style={[styles.btnDefaultText, { color: showMoreActions ? Color.accent : Color.textTertiary }]}>
                {showMoreActions ? t("agentDossier.less") : t("agentDossier.more")}
              </Text>
              <Text style={[styles.btnDefaultText, { color: Color.textMuted, marginLeft: 4 }]}>▸</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.btnPrimary,
                pressed && styles.btnPrimaryPressed,
                !isDesktop && styles.btnCompact,
              ]}
              onPress={onClose}
              testID="agent-dossier-footer-close-button"
            >
              <Text style={styles.btnPrimaryText}>{t("agentDossier.close")}</Text>
            </Pressable>
          </View>
        </View>

        {/* ── MORE ACTIONS PANEL ── */}
        {showMoreActions && (
          <View style={[styles.morePanel, !isDesktop && styles.morePanelMobile]}>
            <View style={styles.morePanelSection}>
              <Text style={styles.morePanelSectionLabel}>{t("agentDossier.control")}</Text>
              <View style={[styles.morePanelRow, !isDesktop && styles.morePanelRowMobile]}>
                <Pressable
                  style={({ pressed }) => [
                    styles.btnAction,
                    pressed && styles.btnActionPressed,
                    !isDesktop && styles.btnCompact,
                  ]}
                  disabled={actionStates.run_once === "loading"}
                  onPress={() => doAction("run_once")}
                  testID="agent-dossier-run-once-button"
                >
                  <PlayIcon color={Color.accent} />
                  <Text style={styles.btnActionText}>{btnLabel("run_once", "RUN ONCE")}</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.btnAction,
                    pressed && styles.btnActionPressed,
                    !isDesktop && styles.btnCompact,
                  ]}
                  disabled={actionStates.clear_cooldown === "loading"}
                  onPress={() => doAction("clear_cooldown", state?.task_id || "")}
                  testID="agent-dossier-clear-cooldown-button"
                >
                  <RebootIcon color={Color.accent} />
                  <Text style={styles.btnActionText}>{btnLabel("clear_cooldown", "CLR COOLDOWN")}</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.btnAction,
                    pressed && styles.btnActionPressed,
                    !isDesktop && styles.btnCompact,
                  ]}
                  disabled={actionStates.stop === "loading"}
                  onPress={() => doAction("stop")}
                  testID="agent-dossier-halt-node-button"
                >
                  <StopIcon color={Color.warning} />
                  <Text style={styles.btnActionText}>{btnLabel("stop", "HALT NODE")}</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.btnAction,
                    pressed && styles.btnActionPressed,
                    !isDesktop && styles.btnCompact,
                  ]}
                  disabled={actionStates.uninstall === "loading"}
                  onPress={() => doAction("uninstall")}
                  testID="agent-dossier-uninstall-button"
                >
                  <TrashIcon color={Color.error} />
                  <Text style={styles.btnActionText}>{btnLabel("uninstall", "UNINSTALL")}</Text>
                </Pressable>
              </View>
            </View>
            <View style={styles.morePanelSection}>
              <Text style={styles.morePanelSectionLabel}>{t("agentDossier.diagnostics")}</Text>
              <View style={[styles.morePanelRow, !isDesktop && styles.morePanelRowMobile]}>
                <Pressable
                  style={({ pressed }) => [
                    styles.btnAction,
                    pressed && styles.btnActionPressed,
                    !isDesktop && styles.btnCompact,
                  ]}
                  onPress={() =>
                    openModal(ModalType.ProviderTest, { id: resolvedAgentId, role: agent.role || agent.id })
                  }
                  testID="agent-dossier-test-provider-button"
                >
                  <CheckIcon color={Color.warning} />
                  <Text style={styles.btnActionText}>{t("agentDossier.testProvider")}</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.btnAction,
                    pressed && styles.btnActionPressed,
                    !isDesktop && styles.btnCompact,
                  ]}
                  onPress={() => openModal(ModalType.TaskPreview, { id: resolvedAgentId })}
                  testID="agent-dossier-preview-tasks-button"
                >
                  <EyeIcon color={Color.accent} />
                  <Text style={styles.btnActionText}>{t("agentDossier.previewTasks")}</Text>
                </Pressable>
              </View>
            </View>
            <View style={styles.morePanelSection}>
              <Text style={[styles.morePanelSectionLabel, { color: Color.error }]}>{t("agentDossier.dangerZone")}</Text>
              <View style={[styles.morePanelRow, !isDesktop && styles.morePanelRowMobile]}>
                <Pressable
                  style={({ pressed }) => [
                    styles.btnDanger,
                    pressed && styles.btnDangerPressed,
                    !isDesktop && styles.btnCompact,
                  ]}
                  disabled={actionStates.delete === "loading"}
                  onPress={doDelete}
                  testID="agent-dossier-delete-agent-button"
                >
                  <TrashIcon color={Color.error} />
                  <Text style={styles.btnDangerText}>{btnLabel("delete", "DELETE AGENT")}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Color.bg,
  },
  neonTop: {
    height: 2,
    backgroundColor: Color.accent,
    opacity: 0.8,
    boxShadow: "0px 0px 10px rgba(129, 236, 255, 0.5)",
  },

  // ── header ──────────────────────────────────
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(129, 236, 255, 0.07)",
    backgroundColor: Color.card,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    flex: 1,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 4,
    backgroundColor: "#0A1520",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.12)",
    flexShrink: 0,
  },
  headerInfo: {
    flex: 1,
    gap: 4,
  },
  agentName: {
    fontSize: font.xl,
    fontWeight: "700",
    color: Color.text,
    fontFamily: FontFamily.display,
    textTransform: "uppercase",
    letterSpacing: -0.2,
  },
  agentUid: {
    fontSize: font.xs,
    color: "rgba(129, 236, 255, 0.4)",
    fontFamily: FontFamily.mono,
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 3,
    borderWidth: 1,
  },
  statusDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  statusBadgeText: {
    fontSize: font.xs,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
    letterSpacing: 0.8,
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
    color: Color.textSecondary,
    fontSize: font.mini,
  },

  // ── body ──────────────────────────────────
  body: {
    flex: 1,
    padding: 20,
    minHeight: 0,
  },

  // ── stats grid ──────────────────────────────────
  statsGrid: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 16,
    flexShrink: 0,
  },
  statBox: {
    flex: 1,
    backgroundColor: Color.card,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.04)",
    padding: 14,
    overflow: "hidden",
    position: "relative",
  },
  statBg: {
    position: "absolute",
    right: 10,
    top: 8,
    fontSize: font.xxl,
    color: "rgba(255,255,255,0.03)",
    fontFamily: FontFamily.mono,
  },
  statLabel: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 6,
  },
  statVal: {
    fontSize: font.xxl,
    fontWeight: "700",
    color: Color.text,
    fontFamily: FontFamily.mono,
  },

  // ── warning ──────────────────────────────────
  warningBanner: {
    padding: 10,
    backgroundColor: "rgba(244, 162, 97, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(244, 162, 97, 0.3)",
    marginBottom: 14,
    flexShrink: 0,
  },
  warningText: {
    fontSize: font.xs,
    color: "#F4A261",
    fontFamily: FontFamily.mono,
    lineHeight: 15,
  },

  // ── grid ──────────────────────────────────
  grid: {
    flex: 1,
    flexDirection: "row",
    gap: 20,
    minHeight: 0,
    overflow: "hidden",
  },
  gridColLeft: {
    width: 240,
    flexShrink: 0,
    flexDirection: "column",
    minHeight: 0,
    overflow: "hidden",
  },
  gridColRight: {
    flex: 1,
    flexDirection: "column",
    minHeight: 0,
    overflow: "hidden",
  },

  // ── section headings ──────────────────────────────────
  sectionHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
    flexShrink: 0,
  },
  sectionLine: {
    width: 14,
    height: 1,
    backgroundColor: "rgba(129, 236, 255, 0.25)",
  },
  sectionHeadingText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: "rgba(129, 236, 255, 0.35)",
    fontFamily: FontFamily.mono,
    letterSpacing: 1.8,
    textTransform: "uppercase",
  },

  // ── timeline ──────────────────────────────────
  timelineWrap: {
    flex: 1,
    overflow: "hidden",
    minHeight: 0,
  },
  timelineRail: {
    position: "absolute",
    left: 9,
    top: 6,
    bottom: 0,
    width: 1,
    backgroundColor: "rgba(129, 236, 255, 0.12)",
  },
  tlItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 10,
  },
  tlDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 3,
    flexShrink: 0,
    borderWidth: 2,
    borderColor: Color.bg,
  },
  tlCard: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.02)",
    padding: 6,
    borderWidth: 0.5,
    borderColor: "rgba(255,255,255,0.04)",
  },
  tlId: {
    fontSize: font.xs,
    color: Color.accent,
    fontFamily: FontFamily.mono,
    fontWeight: "600",
    marginBottom: 4,
  },
  tlStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  tlDotSmall: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    flexShrink: 0,
  },
  tlStatusText: {
    fontSize: font.xs,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
    letterSpacing: 0.6,
  },

  // ── terminal ──────────────────────────────────
  terminal: {
    maxHeight: 150,
    backgroundColor: "rgba(0,0,0,0.4)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.04)",
    marginBottom: 14,
    flexShrink: 0,
  },
  termLine: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 3,
    flexWrap: "wrap",
  },
  termTs: {
    fontSize: font.xs,
    color: "rgba(129,236,255,0.2)",
    fontFamily: FontFamily.mono,
    flexShrink: 0,
  },
  termLabel: {
    fontSize: font.xs,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
    minWidth: 35,
    flexShrink: 0,
  },
  termMsg: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    flex: 1,
    lineHeight: 13,
  },

  // ── run history ──────────────────────────────────
  runHistHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexShrink: 0,
  },
  refreshBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.15)",
  },
  refreshBtnText: {
    fontSize: font.xs,
    color: Color.accent,
    fontFamily: FontFamily.mono,
    fontWeight: "700",
  },
  runHistList: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.2)",
  },
  runItem: {
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderBottomWidth: 0.5,
    borderBottomColor: "rgba(255,255,255,0.04)",
  },
  runItemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  runStatus: {
    fontSize: font.xs,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
    width: 60,
    flexShrink: 0,
  },
  runTaskId: {
    flex: 1,
    fontSize: font.xs,
    color: Color.accent,
    fontFamily: FontFamily.mono,
    fontWeight: "600",
  },
  runDur: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    flexShrink: 0,
  },
  runSummary: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    marginTop: 2,
  },
  runMeta: {
    fontSize: font.xs,
    color: "rgba(136, 153, 170, 0.35)",
    fontFamily: FontFamily.mono,
    marginTop: 1,
  },

  // ── footer ──────────────────────────────────
  footer: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.05)",
    backgroundColor: Color.card,
    padding: 0,
  },
  footerInner: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  footerPrimary: {
    flexDirection: "row",
    gap: 6,
    flexWrap: "wrap",
  },
  footerSecondary: {
    flexDirection: "row",
    gap: 6,
    flexWrap: "wrap",
    alignItems: "center",
  },
  btnPrimary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: Color.accent,
    cursor: "pointer",
  },
  btnPrimaryPressed: {
    opacity: 0.8,
    backgroundColor: "#6BD8E8",
  },
  btnPrimaryText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.bg,
    fontFamily: FontFamily.mono,
    letterSpacing: 0.8,
  },
  btnDefault: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(255,255,255,0.04)",
    cursor: "pointer",
  },
  btnDefaultPressed: {
    backgroundColor: "rgba(255,255,255,0.1)",
    borderColor: "rgba(255,255,255,0.2)",
  },
  btnDefaultText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.textTertiary,
    fontFamily: FontFamily.mono,
    letterSpacing: 0.6,
  },

  // ── more panel ──────────────────────────────────
  morePanel: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.06)",
    backgroundColor: "#060C14",
    padding: 14,
    gap: 12,
  },
  morePanelSection: {
    gap: 6,
  },
  morePanelSectionLabel: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.textMuted,
    fontFamily: FontFamily.display,
    letterSpacing: 1.5,
    textTransform: "uppercase",
    marginBottom: 2,
  },
  morePanelRow: {
    flexDirection: "row",
    gap: 6,
    flexWrap: "wrap",
    alignItems: "center",
  },
  btnAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(255,255,255,0.03)",
    cursor: "pointer",
  },
  btnActionPressed: {
    backgroundColor: "rgba(255,255,255,0.08)",
    borderColor: "rgba(255,255,255,0.18)",
  },
  btnActionText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.textTertiary,
    fontFamily: FontFamily.mono,
    letterSpacing: 0.6,
  },
  btnDanger: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: "rgba(255,113,108,0.3)",
    backgroundColor: "rgba(255,113,108,0.1)",
    cursor: "pointer",
  },
  btnDangerPressed: {
    backgroundColor: "rgba(255,113,108,0.2)",
    borderColor: Color.error,
  },
  btnDangerText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.error,
    fontFamily: FontFamily.mono,
    letterSpacing: 0.8,
  },

  // ── misc ──────────────────────────────────
  emptyText: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    paddingVertical: 8,
    textAlign: "center",
  },
  bodyMobile: {
    padding: 10,
  },
  statsGridMobile: {
    marginBottom: 8,
    gap: 6,
  },
  gridMobile: {
    gap: 10,
  },
  morePanelMobile: {
    padding: 8,
    gap: 8,
  },
  morePanelRowMobile: {
    gap: 4,
  },
  btnCompact: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    gap: 4,
  },
});
