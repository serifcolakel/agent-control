import * as WebBrowser from "expo-web-browser";
import type { Widget } from "expo-widgets";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DimensionValue, StyleProp, ViewStyle } from "react-native";
import {
  ActivityIndicator,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import DeskGrid from "@/components/desks/DeskGrid";
import {
  ChartBarsIcon,
  ClockIcon,
  CodeBracketsIcon,
  DocumentIcon,
  GitBranchIcon,
  GithubIcon,
  GlobeIcon,
  LightningIcon,
  LockIcon,
  RefreshIcon,
} from "@/components/icons/Icons";
import Header from "@/components/layout/Header";
import QueryState from "@/components/shared/QueryState";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import {
  useAgentStatesQuery,
  useAgentsQuery,
  useCliInstallStatusQuery,
  useGitProjectsQuery,
  useSysInfoQuery,
} from "@/hooks/useQueries";
import { t } from "@/i18n";
import { getPendingApprovals, installCliTool, respondToApproval, setApiBaseUrl } from "@/services/api";
import { sseClient } from "@/services/sse";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import { ModalType } from "@/types";
import { sfx } from "@/utils/sfx";
import { deleteItem, getItem, saveItem } from "@/utils/storage";
import type { AgentStatusProps } from "@/widgets/AgentStatusWidget";

let AgentStatusWidget: Widget<AgentStatusProps, undefined> | null = null;

type ConnStatus = "connected" | "disconnected" | "reconnecting";

interface GitHubUser {
  login: string;
  name?: string;
  avatar?: string;
}

interface Approval {
  id: string;
  agent_id: string;
  task_id: string;
  task_identifier: string;
  task_title: string;
  status: string;
  created_at: string;
}

interface UnifiedLog {
  m: string;
  id: string;
  color: string;
  tagClass: string;
  tagText: string;
  ts: string;
}

export default function Dashboard() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 992;
  const isMobile = !isDesktop;

  const { agents, agentStates, updateAgentState, loading, error } = useAgentStore();

  const openModal = useUiStore((s) => s.openModal);
  const sidebarOpen = useUiStore((s) => s.sidebarOpen);
  const rightSidebarOpen = useUiStore((s) => s.rightSidebarOpen);
  const [connStatus, setConnStatus] = useState<ConnStatus>("disconnected");

  const [leftWidth, setLeftWidth] = useState(250);
  const [rightWidth, setRightWidth] = useState(250);

  const [utcTime, setUtcTime] = useState("");
  const [utcDate, setUtcDate] = useState("");

  const [logSearch, setLogSearch] = useState("");
  const [activeLogFilter, setActiveLogFilter] = useState<"all" | "pre" | "post" | "sub" | "agent">("all");
  const eventLogEndRef = useRef<ScrollView>(null);
  const prevStatesRef = useRef<Record<string, { active?: boolean; task_id?: string }>>({});

  const [ghUser, setGhUser] = useState<GitHubUser | null>(null);
  const [pendingApprovals, setPendingApprovals] = useState<Approval[]>([]);

  useEffect(() => {
    const fetchApprovals = async () => {
      try {
        const list = await getPendingApprovals();
        setPendingApprovals((list as Approval[]) || []);
      } catch (e) {
        console.warn("Failed to fetch pending approvals", e);
      }
    };

    fetchApprovals();
    const interval = setInterval(fetchApprovals, 4000);
    return () => clearInterval(interval);
  }, []);

  const { data: sysInfo, refetch: refetchSysInfo, error: sysInfoError, isLoading: sysInfoLoading } = useSysInfoQuery();
  const { data: cliStatus = [], refetch: refetchCliStatus } = useCliInstallStatusQuery();
  const { data: gitProjects = [] } = useGitProjectsQuery();
  const { error: agentsError, isLoading: agentsLoading } = useAgentsQuery();
  const { error: statesError, isLoading: statesLoading } = useAgentStatesQuery();

  useEffect(() => {
    const updateClock = () => {
      const d = new Date();
      const timeStr = d.toUTCString().slice(17, 25);
      const utc = d.toUTCString();
      const dateStr = `${utc.slice(0, 3).toUpperCase()} · ${utc.slice(8, 11).toUpperCase()} ${utc.slice(5, 7)} · ${utc.slice(12, 16)}`;
      setUtcTime(timeStr);
      setUtcDate(dateStr);
    };
    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    async function updateWidget() {
      const activeCount = agents.filter((a) => agentStates.get(a.id)?.active).length;
      const workingCount = agents.filter((a) =>
        ["working", "executing"].includes((agentStates.get(a.id)?.status || "").toLowerCase()),
      ).length;
      const blockedCount = agents.filter(
        (a) => (agentStates.get(a.id)?.status || "").toLowerCase() === "blocked",
      ).length;
      const totalEvents = agents.reduce((acc, a) => acc + (agentStates.get(a.id)?.logs?.length || 0), 0);
      if (!AgentStatusWidget) {
        try {
          AgentStatusWidget = (await import("@/widgets/AgentStatusWidget")).default;
        } catch {
          return;
        }
      }
      try {
        AgentStatusWidget?.updateSnapshot({ activeCount, workingCount, blockedCount, totalEvents });
      } catch {}
    }
    updateWidget();
  }, [agents, agentStates]);

  useEffect(() => {
    if (Platform.OS === "web") {
      try {
        const getCookie = (name: string) => {
          const value = `; ${document.cookie}`;
          const parts = value.split(`; ${name}=`);
          if (parts.length === 2) return parts.pop()?.split(";").shift() || null;
          return null;
        };
        const userCookie = getCookie("github_user");
        if (userCookie) {
          const decoded = decodeURIComponent(escape(window.atob(userCookie)));
          const user = JSON.parse(decoded);
          setGhUser(user);
        }
      } catch (e) {
        console.warn("Failed to parse github_user cookie", e);
      }
    } else {
      const stored = getItem("github_user");
      if (stored) {
        try {
          setGhUser(JSON.parse(stored));
        } catch {}
      }
    }
  }, []);

  useEffect(() => {
    async function initConnection() {
      const storedUrl = await getItem("server_url");
      if (storedUrl) {
        setApiBaseUrl(storedUrl);
        sseClient.setApiBaseUrl(storedUrl);
      }

      const lw = await getItem("ac_left_w");
      if (lw) setLeftWidth(Number(lw) || 250);
      const rw = await getItem("ac_right_w");
      if (rw) setRightWidth(Number(rw) || 250);

      sseClient.connect();
    }

    initConnection();

    const unsubState = sseClient.onAgentState((state) => {
      const key = state.agent_id || state.id;
      if (key) {
        const prev = prevStatesRef.current[key];
        if (prev) {
          if (!prev.active && state.active) sfx.taskStart();
          else if (prev.active && !state.active) sfx.taskDone();
          else if (prev.task_id !== state.task_id && state.task_id) sfx.statusChange();
        }
        prevStatesRef.current[key] = { active: state.active, task_id: state.task_id };
      }
      updateAgentState(state);
    });
    const unsubStatus = sseClient.onStatusChange((status) => {
      setConnStatus(status);
    });

    return () => {
      unsubState();
      unsubStatus();
      sseClient.disconnect();
    };
  }, [updateAgentState]);

  const handleLeftMouseDown = (e: { preventDefault: () => void; clientX: number }) => {
    e.preventDefault();
    const onMove = (ev: MouseEvent) => {
      const w = Math.max(160, Math.min(620, ev.clientX));
      setLeftWidth(w);
      if (typeof window !== "undefined") {
        window.localStorage.setItem("ac_left_w", String(w));
      }
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleRightMouseDown = (e: { preventDefault: () => void; clientX: number }) => {
    e.preventDefault();
    const onMove = (ev: MouseEvent) => {
      const w = Math.max(180, Math.min(620, window.innerWidth - ev.clientX));
      setRightWidth(w);
      if (typeof window !== "undefined") {
        window.localStorage.setItem("ac_right_w", String(w));
      }
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const base64Decode = (str: string): string => {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const lookup = new Uint8Array(256);
    for (let i = 0; i < chars.length; i++) {
      lookup[chars.charCodeAt(i)] = i;
    }
    const buffer = str.replace(/=+$/, "");
    const len = buffer.length;
    let bytes = "";
    for (let i = 0; i < len; i += 4) {
      const chunk = [
        buffer.charCodeAt(i) || 0,
        buffer.charCodeAt(i + 1) || 0,
        buffer.charCodeAt(i + 2) || 0,
        buffer.charCodeAt(i + 3) || 0,
      ];
      const w = lookup[chunk[0]];
      const x = lookup[chunk[1]];
      const y = lookup[chunk[2]];
      const z = lookup[chunk[3]];
      const val = (w << 18) | (x << 12) | (y << 6) | z;
      bytes += String.fromCharCode((val >> 16) & 255);
      if (i + 2 < len) {
        bytes += String.fromCharCode((val >> 8) & 255);
      }
      if (i + 3 < len) {
        bytes += String.fromCharCode(val & 255);
      }
    }
    try {
      return decodeURIComponent(escape(bytes));
    } catch {
      return bytes;
    }
  };

  const handleDeepLink = async (url: string) => {
    if (!url) return;
    try {
      const match = url.match(/user=([^&]+)/);
      if (match?.[1]) {
        const userBase64 = decodeURIComponent(match[1]);
        const rawJson = base64Decode(userBase64);
        const user = JSON.parse(rawJson);
        setGhUser(user);
        saveItem("github_user", JSON.stringify(user));
      }
    } catch (e) {
      console.warn("Failed to parse deep link URL", e);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: NOP
  useEffect(() => {
    if (Platform.OS === "web") return;

    const handleUrlEvent = (event: { url: string }) => {
      handleDeepLink(event.url);
    };

    const sub = Linking.addEventListener("url", handleUrlEvent);
    Linking.getInitialURL().then((url) => {
      if (url) {
        handleDeepLink(url);
      }
    });

    return () => {
      sub.remove();
    };
  }, []);

  const handleGithubLogin = async () => {
    const storedUrl = await getItem("server_url");
    const base = storedUrl || "http://localhost:8080";

    if (Platform.OS === "web") {
      const authUrl = `${base.endsWith("/") ? base.slice(0, -1) : base}/auth/github`;
      window.location.href = authUrl;
    } else {
      const authUrl = `${base.endsWith("/") ? base.slice(0, -1) : base}/auth/github?platform=mobile`;
      try {
        const result = await WebBrowser.openAuthSessionAsync(authUrl, "agent-control://auth-callback");
        if (result.type === "success" && result.url) {
          handleDeepLink(result.url);
        }
      } catch (error) {
        console.warn("Failed to open auth session", error);
      }
    }
  };

  const handleGithubLogout = async () => {
    const storedUrl = await getItem("server_url");
    const base = storedUrl || "http://localhost:8080";
    const logoutUrl = `${base.endsWith("/") ? base.slice(0, -1) : base}/auth/logout`;

    setGhUser(null);
    deleteItem("github_user");

    if (Platform.OS === "web") {
      window.location.href = logoutUrl;
    }
  };

  const handleOpenEmail = async () => {
    const url = "mailto:serifcolakel0@gmail.com";
    try {
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) {
        await Linking.openURL(url);
      }
    } catch (err) {
      console.warn("Failed to open email link", err);
    }
  };

  const [installingToolId, setInstallingToolId] = useState<string | null>(null);
  const [expandedCliTool, setExpandedCliTool] = useState<string | null>(null);

  const handleInstallCli = async (toolId: string) => {
    setInstallingToolId(toolId);
    try {
      const res = await installCliTool({ tool_id: toolId });
      if ((res as { success?: boolean })?.success) {
        refetchSysInfo();
        refetchCliStatus();
      } else {
        alert(t("dashboard.failedToInstall", { error: (res as { error?: string })?.error || "unknown error" }));
      }
    } catch (err: unknown) {
      alert(t("dashboard.errorMsg", { message: err instanceof Error ? err.message : String(err) }));
    } finally {
      setInstallingToolId(null);
    }
  };

  const unifiedLogs = useMemo(() => {
    const rows: UnifiedLog[] = [];
    const ts = new Date().toTimeString().slice(0, 8);

    const classifyLog = (m: string) => {
      const low = m.toLowerCase();
      if (low.includes("[task_start]") || low.includes("processing ") || low.includes("command started for")) {
        return { tagClass: "pre", tagText: t("dashboard.logTagTaskStart") };
      }
      if (
        low.includes("[task_done]") ||
        low.includes(" status=completed") ||
        low.includes(" status=success") ||
        low.includes("completed with status=completed") ||
        low.includes("completed with status=success")
      ) {
        return { tagClass: "post", tagText: t("dashboard.logTagTaskDone") };
      }
      if (low.includes("[task_blocked]") || low.includes(" status=blocked") || low.includes(" blocked:")) {
        return { tagClass: "post", tagText: t("dashboard.logTagTaskBlocked") };
      }
      if (low.includes("[task_failed]") || low.includes(" status=failed") || low.includes("error")) {
        return { tagClass: "post", tagText: t("dashboard.logTagTaskError") };
      }
      if (low.includes("spawn") || low.includes("subagent")) {
        return { tagClass: "sub", tagText: t("dashboard.logTagSubagent") };
      }
      return { tagClass: "agent", tagText: t("dashboard.logTagAgentLog") };
    };

    // biome-ignore lint/complexity/noForEach: NOP
    agents.forEach((a) => {
      const state = agentStates.get(a.id);
      const entries = (state?.logs || []).slice(-20);
      // biome-ignore lint/complexity/noForEach: NOP
      entries.forEach((raw) => {
        const m = (raw || "").trim();
        if (!m || m.toLowerCase() === "[cycle_start] -" || m.toLowerCase() === "[idle] -") return;
        const cls = classifyLog(m);
        rows.push({
          m: m.slice(0, 160),
          id: a.id,
          color: a.color || Color.accent,
          tagClass: cls.tagClass,
          tagText: cls.tagText,
          ts,
        });
      });
    });

    return rows.slice(-100);
  }, [agents, agentStates]);

  const filteredLogs = useMemo(() => {
    return unifiedLogs.filter((log) => {
      const matchFilter = activeLogFilter === "all" || log.tagClass === activeLogFilter;
      const matchSearch =
        !logSearch ||
        log.m.toLowerCase().includes(logSearch.toLowerCase()) ||
        log.id.toLowerCase().includes(logSearch.toLowerCase());
      return matchFilter && matchSearch;
    });
  }, [unifiedLogs, activeLogFilter, logSearch]);

  const activeCount = agents.filter((a) => agentStates.get(a.id)?.active).length;
  const workingCount = agents.filter((a) =>
    ["working", "executing"].includes((agentStates.get(a.id)?.status || "").toLowerCase()),
  ).length;
  const blockedCount = agents.filter((a) => (agentStates.get(a.id)?.status || "").toLowerCase() === "blocked").length;
  const eventsCount = agents.reduce((acc, a) => acc + (agentStates.get(a.id)?.logs || []).length, 0);
  const health =
    blockedCount > 0
      ? t("dashboard.healthDegraded")
      : workingCount > 0
        ? t("dashboard.healthBusy")
        : t("dashboard.healthOptimal");
  const threatLevel = blockedCount > 0 ? t("dashboard.threatCritical") : t("dashboard.threatMinimal");

  const _connColor =
    connStatus === "connected" ? Color.success : connStatus === "reconnecting" ? Color.warning : Color.error;

  const _connLabel =
    connStatus === "connected"
      ? t("dashboard.connConnected")
      : connStatus === "reconnecting"
        ? t("dashboard.connReconnecting")
        : t("dashboard.connDisconnected");

  return (
    <SafeAreaView style={styles.container} testID="home-screen-root">
      <Header />

      <View style={styles.workspace}>
        {loading && agents.length === 0 ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={Color.accent} />
            <Text style={styles.loadingText}>{t("dashboard.connectingSystem")}</Text>
          </View>
        ) : error && agents.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.errorIcon}>!</Text>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              style={styles.configureBtn}
              onPress={() => openModal(ModalType.Settings)}
              testID="home-configure-server-link-button"
            >
              <Text style={styles.configureBtnText}>{t("dashboard.configureBtn")}</Text>
            </Pressable>
            <Text style={styles.retryText} onPress={() => Platform.OS === "web" && window.location.reload()}>
              {t("dashboard.retryConnection")}
            </Text>
          </View>
        ) : (
          <View style={isDesktop ? styles.layoutRow : styles.layoutCol}>
            {isDesktop && sidebarOpen && (
              <ScrollView
                style={[
                  styles.leftSidebar,
                  { width: leftWidth, minWidth: leftWidth, maxWidth: leftWidth, flexShrink: 0 },
                ]}
                horizontal={false}
                showsVerticalScrollIndicator={true}
              >
                <QueryState isLoading={sysInfoLoading} error={sysInfoError}>
                  <View style={styles.sidebarSectionAlt}>
                    <View style={styles.sectionLabel}>
                      <GlobeIcon size={12} />
                      <Text style={styles.sectionLabelTitle}>{t("dashboard.authTitle")}</Text>
                    </View>
                    <View style={styles.authBody}>
                      {ghUser ? (
                        <View style={styles.githubProfile}>
                          <Image
                            source={{ uri: ghUser.avatar || "https://github.com/identicons/git.png" }}
                            style={styles.githubAvatar}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.githubName}>{ghUser.name || ghUser.login}</Text>
                            <Text style={styles.githubLogin}>@{ghUser.login}</Text>
                          </View>
                          <Pressable
                            style={styles.githubLogoutBtn}
                            onPress={handleGithubLogout}
                            testID="home-github-logout-button"
                          >
                            <Text style={styles.githubLogoutText}>{t("dashboard.logout")}</Text>
                          </Pressable>
                        </View>
                      ) : (
                        <Pressable
                          style={styles.githubLoginBtn}
                          onPress={handleGithubLogin}
                          testID="home-github-login-button"
                        >
                          <GithubIcon size={16} color="#fff" />
                          <Text style={styles.githubLoginText}>{t("dashboard.loginWithGitHub")}</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>

                  <View style={styles.sidebarSection}>
                    <View style={styles.sectionLabel}>
                      <ChartBarsIcon size={12} />
                      <Text style={styles.sectionLabelTitle}>{t("leftPanel.systemMonitor")}</Text>
                    </View>
                    <View style={{ marginTop: 8 }}>
                      <View style={styles.monitorRow}>
                        <Text style={styles.monitorKey}>{t("leftPanel.ram")}</Text>
                        <Text style={styles.monitorValue}>{(Number(sysInfo?.ram_pct) || 0).toFixed(1)}%</Text>
                      </View>
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.barFill,
                            {
                              width: `${(Number(sysInfo?.ram_pct) || 0).toFixed(1)}%` as DimensionValue,
                              backgroundColor: "rgba(129, 236, 255, 0.5)",
                            },
                          ]}
                        />
                      </View>

                      <View style={[styles.monitorRow, { marginTop: 8 }]}>
                        <Text style={styles.monitorKey}>{t("leftPanel.cpu")}</Text>
                        <Text style={[styles.monitorValue, { color: Color.success }]}>
                          {(Number(sysInfo?.cpu_pct) || 0).toFixed(1)}%
                        </Text>
                      </View>
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.barFill,
                            {
                              width: `${(Number(sysInfo?.cpu_pct) || 0).toFixed(1)}%` as DimensionValue,
                              backgroundColor: Color.success,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  </View>

                  <View style={styles.sidebarSectionAlt}>
                    <View style={styles.sectionLabel}>
                      <CodeBracketsIcon size={12} />
                      <Text style={styles.sectionLabelTitle}>{t("leftPanel.agentProcesses")}</Text>
                      <View
                        style={[
                          styles.ocIndicator,
                          {
                            backgroundColor: sysInfo?.opencode_active ? Color.success : Color.textMuted,
                          },
                        ]}
                      />
                    </View>
                    <View className="proc-list" style={{ marginTop: 8 }}>
                      {(sysInfo?.processes || []).slice(0, 4).map((proc, idx) => {
                        const cmdLower = (proc.cmd || "").toLowerCase();
                        const isOC = cmdLower.includes("opencode") || cmdLower.includes("codex");
                        const isSupv =
                          cmdLower.includes("supervisor") ||
                          cmdLower.includes("office.py") ||
                          cmdLower.includes("main.py");
                        const icon = isOC ? "🤖" : isSupv ? "🔧" : "⚙️";
                        const bClass = proc.cpu > 5 ? "active" : "idle";
                        const bLabel = proc.cpu > 5 ? t("leftPanel.badgeActive") : t("leftPanel.badgeIdle");

                        return (
                          <View key={`${proc.cmd}-${idx}`} className="proc-item" style={styles.procItem}>
                            <Text className="proc-icon" style={styles.procIcon}>
                              {icon}
                            </Text>
                            <View className="proc-info" style={styles.procInfo}>
                              <Text className="proc-name" style={styles.procName} numberOfLines={1}>
                                {proc.cmd}
                              </Text>
                              <Text className="proc-cpu" style={styles.procCpu}>
                                {t("leftPanel.pidCpuMem", { pid: proc.pid, cpu: (Number(proc.cpu) || 0).toFixed(1), mem: (Number(proc.mem) || 0).toFixed(1) })}
                              </Text>
                            </View>
                            <Text
                              className={`proc-badge ${bClass}`}
                              style={[
                                styles.procBadge,
                                bClass === "active" ? styles.procBadgeActive : styles.procBadgeIdle,
                              ]}
                            >
                              {bLabel}
                            </Text>
                          </View>
                        );
                      })}
                      {(sysInfo?.processes || []).length === 0 && (
                        <Text style={styles.emptyText}>{t("leftPanel.noProcesses")}</Text>
                      )}
                    </View>
                  </View>

                  <View style={styles.sidebarSection}>
                    <View style={styles.sectionLabel}>
                      <LightningIcon size={12} />
                      <Text style={styles.sectionLabelTitle}>{t("leftPanel.nativeServices")}</Text>
                    </View>
                    <View className="proc-list" style={{ marginTop: 8 }}>
                      {(sysInfo?.native_services || []).slice(0, 4).map((srv, idx) => {
                        const isActive = srv.pid !== "-";
                        return (
                          <View key={`${srv.name}-${idx}`} className="proc-item" style={styles.procItem}>
                            <Text
                              className={`proc-badge ${isActive ? "active" : "idle"}`}
                              style={[styles.procBadge, isActive ? styles.procBadgeActive : styles.procBadgeIdle]}
                            >
                              {isActive ? t("leftPanel.statusRunning") : t("leftPanel.statusStopped")}
                            </Text>
                            <View className="proc-info" style={styles.procInfo}>
                              <Text className="proc-name" style={styles.procName} numberOfLines={1}>
                                {srv.name}
                              </Text>
                              <Text className="proc-cpu" style={styles.procCpu}>
                                {isActive ? t("leftPanel.pidLabel", { pid: srv.pid }) : t("leftPanel.exitCodeLabel", { code: srv.status })}
                              </Text>
                            </View>
                          </View>
                        );
                      })}
                      {(sysInfo?.native_services || []).length === 0 && (
                        <Text style={styles.emptyText}>{t("leftPanel.noServices")}</Text>
                      )}
                    </View>
                  </View>

                  <View style={styles.sidebarSectionAlt}>
                    <View style={styles.sectionLabel}>
                      <DocumentIcon size={12} />
                      <Text style={styles.sectionLabelTitle}>{t("leftPanel.cliTools")}</Text>
                      <Pressable
                        onPress={() => {
                          refetchSysInfo();
                          refetchCliStatus();
                        }}
                        style={styles.sectionReloadBtn}
                        testID="home-reload-cli-tools-button"
                      >
                        <RefreshIcon size={10} />
                      </Pressable>
                    </View>
                    <View className="cli-status-list" style={{ marginTop: 8 }}>
                      {cliStatus.map((tool) => {
                        const isInstalling = installingToolId === tool.id;
                        return (
                          <View key={tool.id} className="cli-status-row" style={styles.cliStatusRow}>
                            <View style={{ flex: 1 }}>
                              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                                <Text className="cli-name" style={styles.cliName}>
                                  {tool.name || tool.id}
                                </Text>
                                {tool.install_command ? (
                                  <Pressable
                                    onPress={() => setExpandedCliTool(expandedCliTool === tool.id ? null : tool.id)}
                                    style={styles.cliInfoBtn}
                                    testID={`home-cli-tool-expand-button-${tool.id}`}
                                  >
                                    <Text style={styles.cliInfoBtnText}>?</Text>
                                  </Pressable>
                                ) : null}
                              </View>
                              {expandedCliTool === tool.id && tool.install_command ? (
                                <Text style={styles.cliInstallCmd}>{tool.install_command}</Text>
                              ) : null}
                            </View>
                            {tool.installed ? (
                              <Text className="cli-badge cli-installed" style={styles.cliBadgeInstalled}>
                                ✓
                              </Text>
                            ) : (
                              <Pressable
                                className="btn btn-tiny btn-install-cli"
                                style={[styles.cliInstallBtn, isInstalling && { opacity: 0.5 }]}
                                onPress={() => !isInstalling && handleInstallCli(tool.id)}
                                disabled={isInstalling}
                                testID={`home-cli-tool-install-button-${tool.id}`}
                              >
                                {isInstalling ? (
                                  <ActivityIndicator size="small" color={Color.accent} />
                                ) : (
                                  <Text style={styles.cliInstallBtnText}>{t("leftPanel.install")}</Text>
                                )}
                              </Pressable>
                            )}
                          </View>
                        );
                      })}
                    </View>
                  </View>

                  <View style={styles.sidebarSection}>
                    <View style={styles.sectionLabel}>
                      <ClockIcon size={12} />
                      <Text style={styles.sectionLabelTitle}>{t("leftPanel.sessions")}</Text>
                      <Text style={styles.sectionLabelBadge}>({agents.length})</Text>
                    </View>
                    <View style={{ marginTop: 8 }}>
                      {agents.map((a) => {
                        const state = agentStates.get(a.id);
                        const isActive = state?.active || false;
                        return (
                          <Pressable
                            key={a.id}
                            style={[styles.sessionItem, isActive && styles.sessionItemActive]}
                            onPress={() => openModal(ModalType.AgentDossier, { id: a.id })}
                            testID={`home-session-list-item-${a.id}`}
                          >
                            <Text style={styles.sessionName} numberOfLines={1}>
                              {a.id}
                            </Text>
                            <Text style={styles.sessionId} numberOfLines={1}>
                              {state?.task_id || `${a.id.slice(0, 12)}...`}
                            </Text>
                            <View style={styles.sessionMeta}>
                              <Text style={styles.sessionMetaText}>{t("leftPanel.events", { count: (state?.history || []).length })}</Text>
                              <Text
                                style={[
                                  styles.sessionMetaText,
                                  { color: isActive ? Color.success : Color.textSecondary },
                                ]}
                              >
                                {isActive ? t("leftPanel.sessionActive") : t("leftPanel.sessionIdle")}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}
                      {agents.length === 0 && <Text style={styles.emptyText}>{t("leftPanel.noSessions")}</Text>}
                    </View>
                  </View>

                  <View style={styles.sidebarSectionAlt}>
                    <View style={styles.sectionLabel}>
                      <GitBranchIcon size={12} />
                      <Text style={styles.sectionLabelTitle}>{t("leftPanel.gitStatus")}</Text>
                    </View>
                    <View style={{ marginTop: 8 }}>
                      {gitProjects.map((proj, idx) => (
                        <View key={`${proj.repo}-${idx}`} style={styles.gitBox}>
                          <Text style={styles.gitBranch}>⎇ {proj.branch || "main"}</Text>
                          <Text style={styles.gitName} numberOfLines={1}>
                            {proj.name}
                          </Text>
                          <View style={styles.gitStatRow}>
                            <Text style={styles.gitStat}>{t("leftPanel.changed")}</Text>
                            <Text style={[styles.gitStat, { color: Color.success }]}>{t("leftPanel.synced")}</Text>
                          </View>
                          <Text style={styles.gitPath} numberOfLines={1}>
                            {proj.repo}
                          </Text>
                        </View>
                      ))}
                      {gitProjects.length === 0 && <Text style={styles.emptyText}>{t("leftPanel.noWorkspaces")}</Text>}
                    </View>
                  </View>
                </QueryState>
              </ScrollView>
            )}

            {isDesktop && sidebarOpen && (
              <View
                id="left-resizer"
                className="panel-resizer"
                style={styles.resizer as ViewStyle}
                {...(Platform.select({
                  web: { onMouseDown: handleLeftMouseDown },
                  default: {},
                }) as Record<string, unknown>)}
              />
            )}

            <View className="viewport" style={styles.mainViewport}>
              <QueryState
                isLoading={agentsLoading || statesLoading}
                error={agentsError || statesError}
                isEmpty={agents.length === 0}
                emptyMessage={t("dashboard.noAgentsConnected")}
                onRetry={() => {
                  refetchSysInfo();
                  refetchCliStatus();
                }}
              >
                <View className="scene-area" style={styles.sceneArea}>
                  <View className="scene-bg" style={StyleSheet.absoluteFill} />
                  <View className="floor-grid" style={StyleSheet.absoluteFill} />
                  <View className="scanline-overlay" style={StyleSheet.absoluteFill} />

                  <View className="sys-badge" style={styles.sysActiveBadge}>
                    <View style={styles.pulseDot} />
                    <Text style={styles.sysActiveLabel}>{t("dashboard.sysActive")}</Text>
                    <Text style={styles.sysActiveValue}>{t("dashboard.sysTrue")}</Text>
                  </View>

                  <View className="clock-widget" style={styles.clockWidget}>
                    <Text style={styles.clockLabel}>{t("dashboard.utcTime")}</Text>
                    <Text style={[styles.clockTime, isMobile && { fontSize: font.xl }]}>{utcTime || "00:00:00"}</Text>
                    <Text style={styles.clockDate}>{utcDate || "---"}</Text>
                  </View>

                  <ScrollView
                    className="desk-scroll-wrapper"
                    contentContainerStyle={{ paddingBottom: 64, paddingTop: 80, paddingHorizontal: 16 }}
                    showsHorizontalScrollIndicator={false}
                  >
                    {pendingApprovals.map((app) => (
                      <View key={app.id} style={styles.approvalCard}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.approvalTitle}>{t("dashboard.approvalRequired")}</Text>
                          <Text style={styles.approvalText}>
                            {t("dashboard.approvalAgentDesc", { agentId: app.agent_id })}
                          </Text>
                          <Text style={styles.approvalTaskName}>
                            {app.task_title} ({app.task_identifier})
                          </Text>
                        </View>
                        <View style={styles.approvalActions}>
                          <Pressable
                            style={[styles.approvalBtn, styles.approveBtn]}
                            onPress={async () => {
                              try {
                                await respondToApproval(app.id, "approve");
                                setPendingApprovals((prev) => prev.filter((a) => a.id !== app.id));
                              } catch (e) {
                                console.warn("Failed to approve", e);
                              }
                            }}
                          >
                            <Text style={styles.approvalBtnText}>{t("dashboard.approve")}</Text>
                          </Pressable>
                          <Pressable
                            style={[styles.approvalBtn, styles.rejectBtn]}
                            onPress={async () => {
                              try {
                                await respondToApproval(app.id, "reject");
                                setPendingApprovals((prev) => prev.filter((a) => a.id !== app.id));
                              } catch (e) {
                                console.warn("Failed to reject", e);
                              }
                            }}
                          >
                            <Text style={styles.approvalBtnText}>{t("dashboard.reject")}</Text>
                          </Pressable>
                        </View>
                      </View>
                    ))}
                    <DeskGrid />
                  </ScrollView>

                  <View className="rest-area" style={styles.restArea}>
                    <Text style={styles.plant}>🌿</Text>
                    <View className="couch" style={styles.couch} />
                    <Text style={styles.breakZoneText}>{t("dashboard.breakZone")}</Text>
                  </View>
                </View>

                <View className="event-log" style={[styles.eventLog, isMobile && styles.eventLogMobile]}>
                  <View className="log-header" style={styles.logHeader}>
                    <View className="log-title" style={styles.logTitle}>
                      <Text style={{ color: Color.accent, marginRight: 6 }}>⚡</Text>
                      <Text style={styles.logTitleText}>{t("dashboard.eventLog")}</Text>
                      <Text style={styles.logCountText}>{t("dashboard.eventCount", { count: filteredLogs.length })}</Text>
                    </View>
                    <View className="log-controls" style={styles.logControls}>
                      <Pressable
                        className={`filter-pill ${activeLogFilter === "all" ? "active" : ""}`}
                        style={[styles.filterPill, activeLogFilter === "all" && styles.filterPillActive]}
                        onPress={() => setActiveLogFilter("all")}
                        testID="home-log-filter-all-button"
                      >
                        <Text style={[styles.filterPillText, activeLogFilter === "all" && { color: Color.accent }]}>
                          {t("dashboard.filterAll")}
                        </Text>
                      </Pressable>
                      <Pressable
                        className={`filter-pill yellow ${activeLogFilter === "pre" ? "active" : ""}`}
                        style={[styles.filterPill, activeLogFilter === "pre" && styles.filterPillActivePre]}
                        onPress={() => setActiveLogFilter("pre")}
                        testID="home-log-filter-pre-button"
                      >
                        <Text style={[styles.filterPillText, activeLogFilter === "pre" && { color: Color.warningAlt }]}>
                          {t("dashboard.filterPre")}
                        </Text>
                      </Pressable>
                      <Pressable
                        className={`filter-pill green ${activeLogFilter === "post" ? "active" : ""}`}
                        style={[styles.filterPill, activeLogFilter === "post" && styles.filterPillActivePost]}
                        onPress={() => setActiveLogFilter("post")}
                        testID="home-log-filter-post-button"
                      >
                        <Text style={[styles.filterPillText, activeLogFilter === "post" && { color: Color.success }]}>
                          {t("dashboard.filterPost")}
                        </Text>
                      </Pressable>
                      <Pressable
                        className={`filter-pill blue ${activeLogFilter === "sub" ? "active" : ""}`}
                        style={[styles.filterPill, activeLogFilter === "sub" && styles.filterPillActiveSub]}
                        onPress={() => setActiveLogFilter("sub")}
                        testID="home-log-filter-agent-button"
                      >
                        <Text style={[styles.filterPillText, activeLogFilter === "sub" && { color: "#63B3ED" }]}>
                          {t("dashboard.filterAgent")}
                        </Text>
                      </Pressable>

                      <TextInput
                        className="log-search"
                        style={styles.logSearchInput}
                        value={logSearch}
                        onChangeText={setLogSearch}
                        placeholder={t("dashboard.filterLogsPlaceholder")}
                        placeholderTextColor="rgba(165, 171, 184, 0.4)"
                        autoCapitalize="none"
                        autoCorrect={false}
                        testID="home-log-search-input"
                      />
                    </View>
                  </View>

                  <ScrollView
                    ref={eventLogEndRef}
                    className="log-body"
                    style={styles.logBody}
                    contentContainerStyle={{ paddingBottom: 10 }}
                    onContentSizeChange={() => eventLogEndRef.current?.scrollToEnd({ animated: true })}
                  >
                    {filteredLogs.map((log, index) => {
                      let tagColor: string = Color.textTertiary;
                      if (log.tagClass === "pre") tagColor = Color.warningAlt;
                      else if (log.tagClass === "post") tagColor = Color.success;
                      else if (log.tagClass === "sub") tagColor = "#63B3ED";

                      const key = `${log.ts}-${index}`;

                      return (
                        <View key={key} className="log-row" style={styles.logRow}>
                          <Text style={styles.logTs}>{log.ts}</Text>
                          <Text style={[styles.logTag, { color: tagColor }]}>{log.tagText}</Text>
                          <Text style={[styles.logAgentName, { color: log.color }]}>@{log.id}...</Text>
                          <Text style={styles.logMsg} numberOfLines={1}>
                            {log.m}
                          </Text>
                        </View>
                      );
                    })}
                    {filteredLogs.length === 0 && (
                      <Text style={styles.emptyText}>{t("dashboard.noMatchingLogs")}</Text>
                    )}
                  </ScrollView>
                </View>
              </QueryState>
            </View>

            {isDesktop && rightSidebarOpen && (
              <View
                id="right-resizer"
                className="panel-resizer"
                style={styles.resizer as ViewStyle}
                {...(Platform.select({
                  web: { onMouseDown: handleRightMouseDown },
                  default: {},
                }) as Record<string, unknown>)}
              />
            )}

            {isDesktop && rightSidebarOpen && (
              <View
                className="sidebar-right"
                style={[
                  styles.rightSidebar,
                  { width: rightWidth, minWidth: rightWidth, maxWidth: rightWidth, flexShrink: 0 },
                ]}
              >
                <View className="agent-panel-header" style={styles.rightSidebarHeader}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <LightningIcon size={12} />
                    <Text style={styles.rightSidebarTitle}>{t("rightPanel.agentState")}</Text>
                  </View>
                    <Text style={styles.rightSidebarActiveCount}>
                      <Text style={{ color: Color.accent }}>{activeCount}</Text> {t("rightPanel.activeCount", { count: activeCount }).replace(String(activeCount), "").trim()}
                    </Text>
                </View>
                <ScrollView
                  className="agents-list"
                  style={styles.rightSidebarList}
                  showsVerticalScrollIndicator={false}
                >
                  {agents.map((a, idx) => {
                    const state = agentStates.get(a.id);
                    const isActive = state?.active || false;
                    const status = (state?.status || t("rightPanel.offline")).toLowerCase();
                    const _color = a.color || Color.accent;

                    let statusLabel: string;
                    let badgeColor: string;
                    if (!isActive) {
                      statusLabel = t("rightPanel.offlineStatus");
                      badgeColor = Color.error;
                    } else if (status === "working" || status === "executing") {
                      statusLabel = t("rightPanel.working");
                      badgeColor = Color.accent;
                    } else if (status === "blocked") {
                      statusLabel = t("rightPanel.blocked");
                      badgeColor = "#f4a261";
                    } else {
                      statusLabel = t("rightPanel.standby");
                      badgeColor = Color.textMuted;
                    }

                    const avatarUrl = `https://api.dicebear.com/9.x/bottts-neutral/png?seed=${encodeURIComponent(
                      a.id,
                    )}&backgroundColor=0a1520&radius=4&size=48`;

                    return (
                      <Pressable
                        key={a.id}
                        className={`agent-card ${status === "blocked" ? "blocked" : ""}`}
                        style={({ hovered }) =>
                          [
                            styles.agentCard,
                            hovered && styles.agentCardHovered,
                            status === "blocked" && styles.agentCardBlocked,
                          ] as StyleProp<ViewStyle>
                        }
                        onPress={() => openModal(ModalType.AgentDossier, { id: a.id })}
                        testID={`home-agent-card-${a.id}`}
                      >
                        <View className="desk-badge" style={styles.deskBadge}>
                          <Text style={styles.deskBadgeText}>{t("dashboard.deskNumber", { number: idx + 1 })}</Text>
                        </View>
                        <View style={styles.cardInner}>
                          <View style={styles.cardTop}>
                            <Image source={{ uri: avatarUrl }} style={styles.cardAvatar} />
                            <View style={styles.cardInfo}>
                              <Text style={styles.cardName}>{a.id}</Text>
                              <Text style={styles.cardRole} numberOfLines={1}>
                                {a.role || t("rightPanel.agent")}
                              </Text>
                              <View
                                style={[
                                  styles.cardBadges,
                                  { backgroundColor: `${badgeColor}15`, borderColor: badgeColor },
                                ]}
                              >
                                <Text style={[styles.cardBadgeText, { color: badgeColor }]}>
                                  {statusLabel.toUpperCase()}
                                </Text>
                              </View>
                            </View>
                          </View>
                          <View style={styles.cardTask}>
                            <Text style={styles.cardTaskText} numberOfLines={2}>
                              <Text style={styles.cardArrow}>▹</Text>
                              {state?.task || t("rightPanel.awaitingDirectives")}
                            </Text>
                          </View>
                          {isActive && state?.task_id ? (
                            <View style={styles.cardFile}>
                              <Text style={styles.cardFileText}>{t("dashboard.promptPrefix")}{state.task_id}</Text>
                            </View>
                          ) : null}
                          <View style={styles.cardIconRow}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                              <GlobeIcon size={8} color={isActive ? Color.success : Color.textMuted} />
                              <Text style={[styles.iconStat, isActive && { color: Color.success }]}>
                                {isActive ? t("rightPanel.activeStatus") : t("rightPanel.offlineStatus")}
                              </Text>
                            </View>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                              <DocumentIcon
                                size={8}
                                color={(state?.history || []).length > 0 ? Color.success : Color.textMuted}
                              />
                              <Text
                                style={[styles.iconStat, (state?.history || []).length > 0 && { color: Color.success }]}
                              >
                                {t("rightPanel.done", { count: (state?.history || []).length })}
                              </Text>
                            </View>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                              <LockIcon size={8} color={isActive ? Color.warningAlt : Color.textMuted} />
                              <Text style={[styles.iconStat, isActive && { color: Color.warningAlt }]}>
                                {isActive ? t("rightPanel.lockOk") : t("rightPanel.unsecured")}
                              </Text>
                            </View>
                          </View>
                          <View style={styles.cardMetaRow}>
                            <Text style={styles.cardMetaText}>{t("rightPanel.roomLabel", { room: (state?.room || t("rightPanel.workspace")).toUpperCase() })}</Text>
                            <Text style={styles.cardMetaText}>{t("rightPanel.cmdLabel", { cmd: (state?.status || t("rightPanel.offlineStatus")).toUpperCase() })}</Text>
                          </View>
                        </View>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            )}
          </View>
        )}
      </View>

      <View className="app-footer" style={[styles.footer, isMobile && styles.footerMobile]}>
        {isMobile ? (
          <View style={styles.footerMobileContainer}>
            <View style={styles.footerStat}>
              <Text style={[styles.footerLabel, styles.footerLabelMobile]}>{t("dashboard.footerHealth")}</Text>
              <Text
                style={[
                  styles.footerVal,
                  health === t("dashboard.healthOptimal") ? styles.footerValGreen : styles.footerValYellow,
                  styles.footerValMobile,
                ]}
              >
                {health}
              </Text>
            </View>
            <View style={styles.footerStat}>
              <Text style={[styles.footerLabel, styles.footerLabelMobile]}>{t("dashboard.footerActive")}</Text>
              <Text style={[styles.footerVal, styles.footerValCyan, styles.footerValMobile]}>{activeCount}</Text>
            </View>
            <View style={styles.footerStat}>
              <Text style={[styles.footerLabel, styles.footerLabelMobile]}>{t("dashboard.footerWorking")}</Text>
              <Text style={[styles.footerVal, styles.footerValWhite, styles.footerValMobile]}>{workingCount}</Text>
            </View>
            <View style={styles.footerStat}>
              <Text style={[styles.footerLabel, styles.footerLabelMobile]}>{t("dashboard.footerBlocked")}</Text>
              <Text style={[styles.footerVal, styles.footerValWhite, styles.footerValMobile]}>{blockedCount}</Text>
            </View>
            <View style={styles.footerStat}>
              <Text style={[styles.footerLabel, styles.footerLabelMobile]}>{t("dashboard.footerEvents")}</Text>
              <Text style={[styles.footerVal, styles.footerValCyan, styles.footerValMobile]}>{eventsCount}</Text>
            </View>
            <View style={styles.footerStat}>
              <Text style={[styles.footerLabel, styles.footerLabelMobile]}>{t("dashboard.footerThreat")}</Text>
              <View style={styles.threatBars}>
                <View
                  style={[
                    styles.threatBar,
                    styles.threatBarOn,
                    threatLevel === t("dashboard.threatCritical") && { backgroundColor: Color.error },
                  ]}
                />
                <View
                  style={[
                    styles.threatBar,
                    threatLevel === t("dashboard.threatCritical")
                      ? [styles.threatBarOn, { backgroundColor: Color.error }]
                      : styles.threatBarOff,
                  ]}
                />
                <View style={[styles.threatBar, styles.threatBarOff]} />
              </View>
              <Text
                style={[
                  styles.footerVal,
                  threatLevel === t("dashboard.threatCritical") ? styles.footerValRed : styles.footerValGreen,
                  styles.footerValMobile,
                ]}
              >
                {threatLevel}
              </Text>
            </View>
            <View style={styles.footerStat}>
              <Text style={[styles.footerLabel, styles.footerLabelMobile]}>{t("dashboard.footerContact")}</Text>
              <Pressable onPress={handleOpenEmail} testID="home-contact-email-button">
                <Text
                  style={[
                    styles.footerVal,
                    styles.footerValWhite,
                    styles.footerValMobile,
                    { textDecorationLine: "underline", textDecorationColor: "rgba(255,255,255,0.3)" },
                  ]}
                >
                  {t("dashboard.contactEmail")}
                </Text>
              </Pressable>
            </View>
            <View style={styles.footerStat}>
              <Text style={[styles.footerLabel, styles.footerLabelMobile]}>{t("dashboard.footerUtc")}</Text>
              <Text style={[styles.footerVal, styles.footerValWhite, styles.footerValMobile]}>
                {utcTime || "00:00:00"}
              </Text>
            </View>
          </View>
        ) : (
          <>
            <View style={styles.footerRow}>
              <View style={styles.footerStat}>
                <Text style={styles.footerLabel}>{t("dashboard.footerHealth")}</Text>
                <Text style={[styles.footerVal, health === t("dashboard.healthOptimal") ? styles.footerValGreen : styles.footerValYellow]}>
                  {health}
                </Text>
              </View>
              <View style={styles.footerStat}>
                <Text style={styles.footerLabel}>{t("dashboard.footerActive")}</Text>
                <Text style={[styles.footerVal, styles.footerValCyan]}>{activeCount}</Text>
              </View>
              <View style={styles.footerStat}>
                <Text style={styles.footerLabel}>{t("dashboard.footerWorking")}</Text>
                <Text style={[styles.footerVal, styles.footerValWhite]}>{workingCount}</Text>
              </View>
              <View style={styles.footerStat}>
                <Text style={styles.footerLabel}>{t("dashboard.footerBlocked")}</Text>
                <Text style={[styles.footerVal, styles.footerValWhite]}>{blockedCount}</Text>
              </View>
              <View style={styles.footerStat}>
                <Text style={styles.footerLabel}>{t("dashboard.footerEvents")}</Text>
                <Text style={[styles.footerVal, styles.footerValCyan]}>{eventsCount}</Text>
              </View>
            </View>
            <View style={styles.footerRow}>
              <View style={styles.footerStat}>
                <Text style={styles.footerLabel}>{t("dashboard.footerThreat")}</Text>
                <View style={styles.threatBars}>
                  <View
                    style={[
                      styles.threatBar,
                      styles.threatBarOn,
                      threatLevel === t("dashboard.threatCritical") && { backgroundColor: Color.error },
                    ]}
                  />
                  <View
                    style={[
                      styles.threatBar,
                      threatLevel === t("dashboard.threatCritical")
                        ? [styles.threatBarOn, { backgroundColor: Color.error }]
                        : styles.threatBarOff,
                    ]}
                  />
                  <View style={[styles.threatBar, styles.threatBarOff]} />
                </View>
                <Text
                  style={[styles.footerVal, threatLevel === t("dashboard.threatCritical") ? styles.footerValRed : styles.footerValGreen]}
                >
                  {threatLevel}
                </Text>
              </View>
              <View style={styles.footerSep} />
              <View style={styles.footerStat}>
                <Text style={styles.footerLabel}>{t("dashboard.footerContact")}</Text>
                <Pressable onPress={handleOpenEmail} testID="home-contact-email-button">
                  <Text
                    style={[
                      styles.footerVal,
                      styles.footerValWhite,
                      { textDecorationLine: "underline", textDecorationColor: "rgba(255,255,255,0.3)" },
                    ]}
                  >
                    {t("dashboard.contactEmail")}
                  </Text>
                </Pressable>
              </View>
              <View style={styles.footerSep} />
              <View style={styles.footerStat}>
                <Text style={styles.footerLabel}>{t("dashboard.footerUtc")}</Text>
                <Text style={[styles.footerVal, styles.footerValWhite]}>{utcTime || "00:00:00"}</Text>
              </View>
            </View>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Color.bg,
  },
  statusBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 8,
    backgroundColor: Color.card,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
  },
  statusLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  connDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  connText: {
    fontSize: font.sm,
    color: Color.textSecondary,
  },
  statusRight: {
    fontSize: font.sm,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
  },
  workspace: {
    flex: 1,
  },
  layoutRow: {
    flexDirection: "row",
    flex: 1,
    overflow: "visible",
  },
  layoutCol: {
    flexDirection: "column",
    flex: 1,
  },
  leftSidebar: {
    backgroundColor: Color.card,
    borderRightWidth: 1,
    borderRightColor: "rgba(255, 255, 255, 0.05)",
  },
  leftSidebarMobile: {
    height: 180,
    backgroundColor: Color.card,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
  },
  sidebarTitle: {
    fontSize: font.sm,
    fontWeight: "700",
    color: Color.accent,
    textTransform: "uppercase",
    letterSpacing: 1.8,
    marginBottom: 14,
    fontFamily: FontFamily.display,
  },
  sidebarSection: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  sidebarSectionAlt: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  githubProfile: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  githubAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Color.bg,
  },
  githubName: {
    fontSize: font.sm,
    fontWeight: "700",
    color: Color.text,
    fontFamily: FontFamily.sans,
  },
  githubLogin: {
    fontSize: font.sm,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
  },
  githubLogoutBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    backgroundColor: "rgba(255, 113, 108, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(255, 113, 108, 0.2)",
  },
  githubLogoutText: {
    fontSize: font.sm,
    fontWeight: "700",
    color: Color.error,
    fontFamily: FontFamily.mono,
  },
  authBody: {
    marginTop: 4,
  },
  githubLoginBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    width: "100%",
    paddingVertical: 10,
    paddingHorizontal: 14,
    backgroundColor: "#24292e",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
    borderRadius: 6,
  },
  githubLoginText: {
    fontSize: font.sm,
    fontWeight: "600",
    color: "#fff",
    fontFamily: FontFamily.sans,
  },
  sidebarCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Color.card,
    padding: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.04)",
    gap: 8,
  },
  sidebarCardActive: {
    borderColor: Color.accent,
    backgroundColor: "rgba(129, 236, 255, 0.05)",
  },
  sidebarEmoji: {
    fontSize: font.lg,
  },
  sidebarName: {
    fontSize: font.sm,
    fontWeight: "600",
    color: Color.text,
    fontFamily: FontFamily.mono,
  },
  sidebarSub: {
    fontSize: font.sm,
    color: Color.textSecondary,
  },
  monitorRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 5,
  },
  monitorKey: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  monitorValue: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.text,
    fontFamily: FontFamily.mono,
  },
  barTrack: {
    height: 5,
    backgroundColor: Color.elevated,
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
  },
  procItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: Color.elevated,
    gap: 10,
  },
  procIcon: {
    fontSize: font.md,
    flexShrink: 0,
  },
  procInfo: {
    flex: 1,
    minWidth: 0,
  },
  procName: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    color: Color.textTertiary,
  },
  procCpu: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    marginTop: 2,
  },
  procBadge: {
    fontSize: font.xs,
    fontFamily: FontFamily.display,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    paddingHorizontal: 5,
    paddingVertical: 1,
    flexShrink: 0,
  },
  procBadgeActive: {
    backgroundColor: "rgba(129, 236, 255, 0.12)",
    color: Color.accent,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
  },
  procBadgeIdle: {
    backgroundColor: "#222D3B",
    color: Color.textMuted,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  cliStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
    fontSize: font.sm,
  },
  cliName: {
    fontWeight: "500",
    color: Color.text,
    fontSize: font.sm,
    fontFamily: FontFamily.sans,
  },
  cliInfoBtn: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "rgba(129,236,255,0.15)",
    justifyContent: "center",
    alignItems: "center",
  },
  cliInfoBtnText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.accent,
    lineHeight: 14,
  },
  cliInstallCmd: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    color: Color.accent,
    marginTop: 2,
  },
  cliBadgeInstalled: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Color.success,
    color: "#FFFFFF",
    fontSize: font.sm,
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 20,
    fontFamily: FontFamily.display,
    overflow: "hidden",
  },
  cliInstallBtn: {
    fontSize: font.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: Color.accent,
    backgroundColor: "transparent",
  },
  cliInstallBtnText: {
    fontSize: font.sm,
    fontFamily: FontFamily.display,
    color: Color.accent,
    fontWeight: "700",
  },
  gitBox: {
    backgroundColor: "rgba(0, 0, 0, 0.25)",
    padding: 10,
  },
  gitBranch: {
    color: Color.success,
    marginBottom: 6,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
    fontSize: font.sm,
  },
  gitName: {
    fontSize: font.sm,
    color: Color.textTertiary,
    fontFamily: FontFamily.mono,
    fontWeight: "600",
    marginVertical: 2,
  },
  gitPath: {
    fontSize: font.sm,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
  },
  gitStatRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginVertical: 2,
  },
  gitStat: {
    fontSize: font.sm,
    fontFamily: FontFamily.mono,
    color: Color.textTertiary,
  },
  sectionLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    fontSize: font.xs,
    fontWeight: "700",
    letterSpacing: 1.8,
    textTransform: "uppercase",
    color: Color.textMuted,
    marginBottom: 14,
    fontFamily: FontFamily.display,
  },
  sectionLabelIcon: {
    color: Color.accent,
    flexShrink: 0,
    fontSize: font.xs,
  },
  sectionLabelTitle: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.textMuted,
    textTransform: "uppercase",
    letterSpacing: 1.8,
    fontFamily: FontFamily.display,
  },
  sectionLabelBadge: {
    marginLeft: "auto",
    fontSize: font.xs,
    color: Color.accent,
    fontFamily: FontFamily.mono,
    backgroundColor: "rgba(129, 236, 255, 0.1)",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 3,
  },
  sectionReloadBtn: {
    marginLeft: "auto",
    padding: 2,
  },
  sectionReloadText: {
    fontSize: font.sm,
    color: Color.accent,
    opacity: 0.7,
  },
  ocIndicator: {
    marginLeft: "auto",
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Color.textMuted,
  },
  sessionItem: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    cursor: "pointer",
    marginBottom: 2,
  },
  sessionItemActive: {
    backgroundColor: "rgba(129, 236, 255, 0.06)",
    borderLeftWidth: 2,
    borderLeftColor: Color.accent,
    paddingLeft: 10,
  },
  sessionName: {
    fontSize: font.sm,
    fontWeight: "600",
    color: Color.text,
    fontFamily: FontFamily.sans,
  },
  sessionId: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    marginTop: 2,
  },
  sessionMeta: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 6,
  },
  sessionMetaText: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
  },
  clockWidget: {
    position: "absolute",
    top: 20,
    right: 30,
    alignItems: "center",
    zIndex: 10,
    backgroundColor: "rgba(8, 15, 24, 0.85)",
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
    boxShadow: "0px 0px 30px rgba(129, 236, 255, 0.1)",
  },
  clockLabel: {
    fontSize: font.sm,
    fontFamily: FontFamily.display,
    color: "rgba(129, 236, 255, 0.4)",
    letterSpacing: 2,
    textTransform: "uppercase",
    marginBottom: 4,
  },
  clockTime: {
    fontSize: font.xxl,
    fontFamily: FontFamily.mono,
    fontWeight: "700",
    color: Color.accent,
    letterSpacing: 2,
    lineHeight: 32,
    ...{ textShadow: "0px 0px 12px rgba(129, 236, 255, 0.5)" },
  },
  clockDate: {
    fontSize: font.sm,
    fontFamily: FontFamily.display,
    color: "rgba(129, 236, 255, 0.4)",
    letterSpacing: 1.5,
    marginTop: 4,
  },
  mainViewport: {
    flex: 1,
    minWidth: 0,
    backgroundColor: "#020810",
  },
  sceneArea: {
    flex: 1,
    position: "relative",
    zIndex: 10,
    overflow: "visible",
  },
  sysActiveBadge: {
    position: "absolute",
    top: 20,
    left: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    zIndex: 10,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
    boxShadow: "0px 0px 15px rgba(129, 236, 255, 0.1)" as string,
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Color.accent,
  },
  sysActiveLabel: {
    fontSize: font.sm,
    color: Color.accent,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
  },
  sysActiveValue: {
    fontSize: font.sm,
    color: Color.accent,
    fontFamily: FontFamily.mono,
  },
  restArea: {
    position: "absolute",
    right: 20,
    bottom: "35%",
    width: 80,
    zIndex: 5,
  },
  plant: {
    position: "absolute",
    top: -40,
    right: 0,
    fontSize: font.xxl,
    ...({ textShadow: "0px 0px 8px rgba(16, 185, 129, 0.4)" } as { textShadow: string }),
  },
  couch: {
    width: 70,
    height: 30,
    backgroundColor: "rgba(40, 30, 60, 0.8)",
    borderWidth: 1,
    borderColor: "rgba(100, 80, 160, 0.3)",
    transform: [{ perspective: 400 }, { rotateX: "60deg" }, { rotateZ: "-45deg" }],
    boxShadow: "0px 0px 15px rgba(100, 80, 160, 0.15)" as string,
  },
  breakZoneText: {
    fontSize: font.sm,
    fontFamily: FontFamily.mono,
    color: "rgba(100, 80, 160, 0.5)",
    marginTop: 4,
    textAlign: "center",
  },
  eventLog: {
    height: 220,
    flexShrink: 0,
    backgroundColor: Color.card,
    borderTopWidth: 1,
    borderTopColor: "rgba(129, 236, 255, 0.06)",
  },
  eventLogMobile: {
    height: 160,
    flexShrink: 0,
    backgroundColor: Color.card,
    borderTopWidth: 1,
    borderTopColor: "rgba(129, 236, 255, 0.06)",
  },
  logHeader: {
    height: 40,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#17202C",
    flexShrink: 0,
  },
  logTitle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  logTitleText: {
    fontSize: font.xs,
    fontWeight: "700",
    letterSpacing: 1.5,
    color: Color.textMuted,
    fontFamily: FontFamily.display,
  },
  logCountText: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    fontWeight: "400",
    marginLeft: 4,
  },
  logControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: Color.elevated,
    cursor: "pointer",
  },
  filterPillActive: {
    backgroundColor: "rgba(129, 236, 255, 0.12)",
    borderWidth: 0.5,
    borderColor: Color.accent,
    boxShadow: "0px 0px 8px rgba(129, 236, 255, 0.15)" as string,
  },
  filterPillActivePre: {
    backgroundColor: "rgba(236, 201, 75, 0.12)",
    borderWidth: 0.5,
    borderColor: Color.warningAlt,
    boxShadow: "0px 0px 8px rgba(236, 201, 75, 0.15)" as string,
  },
  filterPillActivePost: {
    backgroundColor: "rgba(16, 185, 129, 0.12)",
    borderWidth: 0.5,
    borderColor: Color.success,
    boxShadow: "0px 0px 8px rgba(16, 185, 129, 0.15)" as string,
  },
  filterPillActiveSub: {
    backgroundColor: "rgba(99, 179, 237, 0.12)",
    borderWidth: 0.5,
    borderColor: "#63B3ED",
    boxShadow: "0px 0px 8px rgba(99, 179, 237, 0.15)" as string,
  },
  filterPillText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    letterSpacing: 0.8,
  },
  logSearchInput: {
    backgroundColor: Color.elevated,
    paddingHorizontal: 10,
    paddingVertical: 3,
    fontSize: font.xs,
    color: Color.textTertiary,
    fontFamily: FontFamily.mono,
    width: 140,
  },
  logBody: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontFamily: FontFamily.mono,
    fontSize: font.xs,
  },
  logRow: {
    flexDirection: "row",
    gap: 8,
    paddingVertical: 2,
    alignItems: "baseline",
  },
  logTs: {
    fontSize: font.xs,
    color: Color.textMuted,
    opacity: 0.5,
    fontFamily: FontFamily.mono,
    flexShrink: 0,
    width: 50,
  },
  logTag: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    fontWeight: "700",
    flexShrink: 0,
    width: 90,
  },
  logAgentName: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    fontWeight: "600",
    width: 160,
    flexShrink: 0,
    opacity: 0.7,
  },
  logMsg: {
    fontSize: font.xs,
    color: Color.textTertiary,
    fontFamily: FontFamily.mono,
    flex: 1,
  },
  rightSidebar: {
    backgroundColor: Color.card,
    borderLeftWidth: 1,
    borderLeftColor: "rgba(255, 255, 255, 0.05)",
    alignSelf: "stretch",
  },
  rightSidebarHeader: {
    height: 44,
    backgroundColor: "#17202C",
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexShrink: 0,
  },
  rightSidebarTitle: {
    fontSize: font.sm,
    fontWeight: "700",
    letterSpacing: 1.5,
    textTransform: "uppercase",
    color: Color.textMuted,
    fontFamily: FontFamily.display,
  },
  rightSidebarActiveCount: {
    fontSize: font.sm,
    color: Color.textTertiary,
    fontFamily: FontFamily.mono,
  },
  rightSidebarList: {
    flex: 1,
    padding: 12,
  },
  agentCard: {
    backgroundColor: "#17202C",
    position: "relative",
    overflow: "hidden",
    cursor: "pointer",
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.05)",
  },
  agentCardHovered: {
    backgroundColor: "#222D3B",
    borderColor: "rgba(129, 236, 255, 0.18)",
    boxShadow: "0px 0px 12px rgba(129, 236, 255, 0.08)" as string,
  },
  agentCardBlocked: {
    borderColor: "rgba(244, 162, 97, 0.4)" as string,
  },
  deskBadge: {
    position: "absolute",
    top: 0,
    right: 0,
    backgroundColor: Color.elevated,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontFamily: FontFamily.mono,
    fontSize: font.xs,
    color: Color.textMuted,
  },
  deskBadgeText: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    fontWeight: "700",
  },
  cardInner: {
    padding: 12,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 8,
  },
  cardAvatar: {
    width: 36,
    height: 36,
    borderRadius: 4,
    backgroundColor: "#0A1520",
  },
  cardInfo: {
    flex: 1,
  },
  cardName: {
    fontSize: font.sm,
    fontWeight: "700",
    color: Color.text,
    fontFamily: FontFamily.display,
  },
  cardRole: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.sans,
    marginTop: 1,
  },
  cardBadges: {
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
    alignSelf: "flex-start",
    marginTop: 6,
  },
  cardBadgeText: {
    fontSize: font.xs,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    fontFamily: FontFamily.display,
  },
  cardTask: {
    marginTop: 0,
    marginBottom: 10,
  },
  cardTaskText: {
    fontSize: font.xs,
    color: Color.textTertiary,
    lineHeight: 14,
    fontFamily: FontFamily.sans,
  },
  cardArrow: {
    color: Color.accent,
    marginRight: 4,
    fontWeight: "700",
  },
  cardFile: {
    backgroundColor: "rgba(0, 0, 0, 0.35)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  cardFileText: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    color: "rgba(129, 236, 255, 0.6)",
  },
  cardIconRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 8,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.04)",
  },
  iconStat: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  cardMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 10,
  },
  cardMetaText: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
  },
  resizer: {
    width: 6,
    cursor: "col-resize",
    alignSelf: "stretch",
    zIndex: 200,
    backgroundColor: "rgba(129, 236, 255, 0.08)",
  },
  footer: {
    backgroundColor: "#020508",
    borderTopWidth: 1,
    borderTopColor: "rgba(129, 236, 255, 0.07)",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    fontFamily: FontFamily.mono,
    fontSize: font.xs,
    minHeight: 32,
  },
  footerMobile: {
    flexWrap: "wrap",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 20,
  },
  footerRowMobile: {
    gap: 10,
  },
  footerStat: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    color: Color.textMuted,
  },
  footerLabel: {
    fontSize: font.sm,
    fontWeight: "700",
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
  },
  footerVal: {
    fontSize: font.sm,
    fontFamily: FontFamily.mono,
    marginLeft: 6,
    fontWeight: "700",
  },
  footerValGreen: {
    color: Color.success,
  },
  footerValYellow: {
    color: Color.warningAlt,
  },
  footerValRed: {
    color: Color.error,
  },
  footerValCyan: {
    color: Color.accent,
  },
  footerValWhite: {
    color: Color.text,
  },
  footerSep: {
    width: 1,
    height: 12,
    backgroundColor: Color.elevated,
  },
  threatBars: {
    flexDirection: "row",
    gap: 3,
    marginHorizontal: 6,
    alignItems: "center",
  },
  threatBar: {
    width: 10,
    height: 5,
  },
  threatBarOn: {
    backgroundColor: Color.success,
  },
  threatBarOff: {
    backgroundColor: Color.elevated,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    gap: 10,
  },
  loadingText: {
    fontSize: font.base,
    color: Color.textSecondary,
  },
  errorIcon: {
    fontSize: font.h1,
    color: Color.error,
    fontWeight: "700",
    width: 48,
    height: 48,
    lineHeight: 48,
    textAlign: "center",
    borderRadius: 24,
    backgroundColor: "rgba(255, 113, 108, 0.12)",
    overflow: "hidden",
  },
  errorText: {
    fontSize: font.md,
    color: Color.error,
    textAlign: "center",
  },
  retryText: {
    fontSize: font.base,
    color: Color.accent,
    marginTop: 8,
  },
  configureBtn: {
    backgroundColor: "rgba(129, 236, 255, 0.08)",
    borderColor: Color.accent,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 10,
  },
  configureBtnText: {
    color: Color.accent,
    fontSize: font.base,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
  },
  emptyText: {
    fontSize: font.sm,
    color: "rgba(136, 153, 170, 0.5)",
    fontFamily: FontFamily.mono,
    textAlign: "center",
    paddingVertical: 4,
  },
  footerMobileContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
    width: "100%",
  },
  footerLabelMobile: {
    fontSize: font.xs,
  },
  footerValMobile: {
    fontSize: font.xs,
    marginLeft: 4,
  },
  approvalCard: {
    backgroundColor: "rgba(255, 165, 0, 0.08)",
    borderColor: "rgba(255, 165, 0, 0.35)",
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
  },
  approvalTitle: {
    color: Color.warning,
    fontSize: font.base,
    fontWeight: "bold",
    fontFamily: FontFamily.mono,
    marginBottom: 4,
  },
  approvalText: {
    color: Color.textSecondary,
    fontSize: font.sm,
    marginBottom: 2,
  },
  approvalTaskName: {
    color: Color.text,
    fontSize: font.sm,
    fontWeight: "600",
    fontFamily: FontFamily.mono,
  },
  approvalActions: {
    flexDirection: "row",
    gap: 8,
  },
  approvalBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  approveBtn: {
    backgroundColor: Color.success,
  },
  rejectBtn: {
    backgroundColor: Color.error,
  },
  approvalBtnText: {
    color: "#fff",
    fontWeight: "bold",
    fontSize: font.xs,
  },
});
