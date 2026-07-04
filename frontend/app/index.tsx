import { useEffect, useCallback, useState, useMemo, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  useWindowDimensions,
  ScrollView,
  Pressable,
  Image,
  Platform,
  TextInput,
  Linking,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import {
  setApiBaseUrl,
  installCliTool,
} from "@/services/api";
import { sseClient } from "@/services/sse";
import { sfx } from "@/utils/sfx";
import { getItem } from "@/utils/storage";
import Header from "@/components/layout/Header";
import DeskGrid from "@/components/desks/DeskGrid";
import QueryState from "@/components/shared/QueryState";
import {
  useSysInfoQuery,
  useCliInstallStatusQuery,
  useGitProjectsQuery,
  useAgentsQuery,
  useAgentStatesQuery,
} from "@/hooks/useQueries";
import {
  ChartBarsIcon,
  CodeBracketsIcon,
  LightningIcon,
  DocumentIcon,
  ClockIcon,
  GitBranchIcon,
  RefreshIcon,
  GlobeIcon,
  LockIcon,
} from "@/components/icons/Icons";
import type { Agent, AgentState, SysInfo, ToolStatus, GitProject } from "@/types";

type ConnStatus = "connected" | "disconnected" | "reconnecting";

interface GitHubUser {
  login: string;
  name?: string;
  avatar?: string;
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
  const isDesktop = width >= 992; // Large tablet or desktop web
  const isMobile = !isDesktop;

  const {
    agents,
    agentStates,
    setAgents,
    setAgentStates,
    updateAgentState,
    setLoading,
    loading,
    error,
  } = useAgentStore();

  const openModal = useUiStore((s) => s.openModal);
  const sidebarOpen = useUiStore((s) => s.sidebarOpen);
  const rightSidebarOpen = useUiStore((s) => s.rightSidebarOpen);
  const [connStatus, setConnStatus] = useState<ConnStatus>("disconnected");

  // Dynamic Sidebar Widths
  const [leftWidth, setLeftWidth] = useState(250);
  const [rightWidth, setRightWidth] = useState(250);

  const [utcTime, setUtcTime] = useState("");
  const [utcDate, setUtcDate] = useState("");

  // Event Log filters & search
  const [logSearch, setLogSearch] = useState("");
  const [activeLogFilter, setActiveLogFilter] = useState<"all" | "pre" | "post" | "sub" | "agent">("all");
  const eventLogEndRef = useRef<ScrollView>(null);
  const prevStatesRef = useRef<Record<string, { active?: boolean; task_id?: string }>>({});

  // GitHub Auth session states
  const [ghUser, setGhUser] = useState<GitHubUser | null>(null);

  // TanStack Query custom hooks
  const { data: sysInfo, refetch: refetchSysInfo, error: sysInfoError, isLoading: sysInfoLoading } = useSysInfoQuery();
  const { data: cliStatus = [], refetch: refetchCliStatus } = useCliInstallStatusQuery();
  const { data: gitProjects = [] } = useGitProjectsQuery();
  const { error: agentsError, isLoading: agentsLoading } = useAgentsQuery();
  const { error: statesError, isLoading: statesLoading } = useAgentStatesQuery();

  // Update Clock every second
  useEffect(() => {
    const updateClock = () => {
      const d = new Date();
      const timeStr = d.toUTCString().slice(17, 25);
      const utc = d.toUTCString();
      const dateStr = utc.slice(0, 3).toUpperCase() + " · " + utc.slice(8, 11).toUpperCase() + " " + utc.slice(5, 7) + " · " + utc.slice(12, 16);
      setUtcTime(timeStr);
      setUtcDate(dateStr);
    };
    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, []);

  // Check GitHub User cookie on Web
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
    }
  }, []);

  // Load width configurations and sync SSE stream on mount
  useEffect(() => {
    async function initConnection() {
      const storedUrl = await getItem("server_url");
      if (storedUrl) {
        setApiBaseUrl(storedUrl);
        sseClient.setApiBaseUrl(storedUrl);
      }

      // Load saved widths
      const lw = await getItem("ac_left_w");
      if (lw) setLeftWidth(parseInt(lw) || 250);
      const rw = await getItem("ac_right_w");
      if (rw) setRightWidth(parseInt(rw) || 250);

      // Connect to SSE stream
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

  // Panel Resizer Drag Handlers (Web-only mouse listeners)
  const handleLeftMouseDown = (e: any) => {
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

  const handleRightMouseDown = (e: any) => {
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

  const handleGithubLogin = async () => {
    const storedUrl = await getItem("server_url");
    const base = storedUrl || "http://localhost:8080";
    const authUrl = `${base.endsWith("/") ? base.slice(0, -1) : base}/auth/github`;
    if (Platform.OS === "web") {
      window.location.href = authUrl;
    }
  };

  const handleGithubLogout = async () => {
    const storedUrl = await getItem("server_url");
    const base = storedUrl || "http://localhost:8080";
    const logoutUrl = `${base.endsWith("/") ? base.slice(0, -1) : base}/auth/logout`;
    if (Platform.OS === "web") {
      window.location.href = logoutUrl;
    }
  };

  const [installingToolId, setInstallingToolId] = useState<string | null>(null);

  const handleInstallCli = async (toolId: string) => {
    setInstallingToolId(toolId);
    try {
      const res = await installCliTool({ tool_id: toolId });
      if ((res as any)?.success) {
        refetchSysInfo();
        refetchCliStatus();
      } else {
        alert("Failed to install: " + ((res as any)?.error || "unknown error"));
      }
    } catch (err: any) {
      alert("Error: " + (err.message || String(err)));
    } finally {
      setInstallingToolId(null);
    }
  };

  // Compile unified system-wide log stream
  const unifiedLogs = useMemo(() => {
    const rows: UnifiedLog[] = [];
    const ts = new Date().toTimeString().slice(0, 8);

    const classifyLog = (m: string) => {
      const low = m.toLowerCase();
      if (
        low.includes("[task_start]") ||
        low.includes("processing ") ||
        low.includes("command started for")
      ) {
        return { tagClass: "pre", tagText: "[TASK START]" };
      }
      if (
        low.includes("[task_done]") ||
        low.includes(" status=completed") ||
        low.includes(" status=success") ||
        low.includes("completed with status=completed") ||
        low.includes("completed with status=success")
      ) {
        return { tagClass: "post", tagText: "[TASK DONE]" };
      }
      if (
        low.includes("[task_blocked]") ||
        low.includes(" status=blocked") ||
        low.includes(" blocked:")
      ) {
        return { tagClass: "post", tagText: "[TASK BLOCKED]" };
      }
      if (
        low.includes("[task_failed]") ||
        low.includes(" status=failed") ||
        low.includes("error")
      ) {
        return { tagClass: "post", tagText: "[TASK ERROR]" };
      }
      if (low.includes("spawn") || low.includes("subagent")) {
        return { tagClass: "sub", tagText: "[SUBAGENT]" };
      }
      return { tagClass: "agent", tagText: "[AGENT LOG]" };
    };

    agents.forEach((a) => {
      const state = agentStates.get(a.id);
      const entries = (state?.logs || []).slice(-20);
      entries.forEach((raw) => {
        const m = (raw || "").trim();
        if (!m || m.toLowerCase() === "[cycle_start] -" || m.toLowerCase() === "[idle] -") return;
        const cls = classifyLog(m);
        rows.push({
          m: m.slice(0, 160),
          id: a.id,
          color: a.color || "#81ECFF",
          tagClass: cls.tagClass,
          tagText: cls.tagText,
          ts,
        });
      });
    });

    return rows.slice(-100);
  }, [agents, agentStates]);

  // Filter logs list based on activeFilter and logSearch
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

  // Footer dynamic stats calculation
  const activeCount = agents.filter((a) => agentStates.get(a.id)?.active).length;
  const workingCount = agents.filter((a) =>
    ["working", "executing"].includes((agentStates.get(a.id)?.status || "").toLowerCase())
  ).length;
  const blockedCount = agents.filter((a) =>
    (agentStates.get(a.id)?.status || "").toLowerCase() === "blocked"
  ).length;
  const eventsCount = agents.reduce((acc, a) => acc + (agentStates.get(a.id)?.logs || []).length, 0);
  const health = blockedCount > 0 ? "DEGRADED" : workingCount > 0 ? "BUSY" : "OPTIMAL";
  const threatLevel = blockedCount > 0 ? "CRITICAL" : "MINIMAL";

  const connColor =
    connStatus === "connected"
      ? "#10B981"
      : connStatus === "reconnecting"
        ? "#FFD709"
        : "#FF716C";

  const connLabel =
    connStatus === "connected"
      ? "Connected"
      : connStatus === "reconnecting"
        ? "Reconnecting..."
        : "Disconnected";

  return (
    <SafeAreaView style={styles.container}>
      <Header />

      {/* Responsive Workspace Grid */}
      <View style={styles.workspace}>
        {loading && agents.length === 0 ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#81ECFF" />
            <Text style={styles.loadingText}>Connecting to system plane...</Text>
          </View>
        ) : error && agents.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.errorIcon}>!</Text>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              style={styles.configureBtn}
              onPress={() => openModal("settings")}
            >
              <Text style={styles.configureBtnText}>⚙ Configure Target Server Link</Text>
            </Pressable>
            <Text style={styles.retryText} onPress={() => window.location.reload()}>
              Tap to retry connection
            </Text>
          </View>
        ) : (
          <View style={isDesktop ? styles.layoutRow : styles.layoutCol}>
            {isDesktop && sidebarOpen && (
              <ScrollView
                style={[
                  styles.leftSidebar,
                  { width: leftWidth, minWidth: leftWidth, maxWidth: leftWidth, flexShrink: 0 }
                ]}
                horizontal={false}
                showsVerticalScrollIndicator={true}
              >
                <QueryState isLoading={sysInfoLoading} error={sysInfoError}>
                  {/* GitHub Authentication */}
                  <View style={styles.sidebarSectionAlt}>
                    <View style={styles.sectionLabel}>
                      <GlobeIcon size={12} />
                      <Text style={styles.sectionLabelTitle}>Authentication</Text>
                    </View>
                    <View style={{ marginTop: 8 }}>
                      {ghUser ? (
                        <View style={styles.githubProfile}>
                          <Image source={{ uri: ghUser.avatar || "https://github.com/identicons/git.png" }} style={styles.githubAvatar} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.githubName}>{ghUser.name || ghUser.login}</Text>
                            <Text style={styles.githubLogin}>@{ghUser.login}</Text>
                          </View>
                          <Pressable style={styles.githubLogoutBtn} onPress={handleGithubLogout}>
                            <Text style={styles.githubLogoutText}>Logout</Text>
                          </Pressable>
                        </View>
                      ) : (
                        <Pressable style={styles.githubLoginBtn} onPress={handleGithubLogin}>
                          <GlobeIcon size={10} color="#A5ABB8" />
                          <Text style={styles.githubLoginText}>Login with GitHub</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>

                  {/* System usage monitor */}
                  <View style={styles.sidebarSection}>
                    <View style={styles.sectionLabel}>
                      <ChartBarsIcon size={12} />
                      <Text style={styles.sectionLabelTitle}>System Monitor</Text>
                    </View>
                    <View style={{ marginTop: 8 }}>
                      <View style={styles.monitorRow}>
                        <Text style={styles.monitorKey}>RAM</Text>
                        <Text style={styles.monitorValue}>{sysInfo?.ram_pct || 0}%</Text>
                      </View>
                      <View style={styles.barTrack}>
                        <View style={[styles.barFill, { width: `${sysInfo?.ram_pct || 0}%`, backgroundColor: "rgba(129, 236, 255, 0.5)" }]} />
                      </View>

                      <View style={[styles.monitorRow, { marginTop: 8 }]}>
                        <Text style={styles.monitorKey}>CPU</Text>
                        <Text style={[styles.monitorValue, { color: "#10B981" }]}>{(Number(sysInfo?.cpu_pct) || 0).toFixed(1)}%</Text>
                      </View>
                      <View style={styles.barTrack}>
                        <View style={[styles.barFill, { width: (Number(sysInfo?.cpu_pct) || 0).toFixed(1) + "%" as any, backgroundColor: "#10B981" }]} />
                      </View>
                    </View>
                  </View>

                  {/* Agent processes */}
                  <View style={styles.sidebarSectionAlt}>
                    <View style={styles.sectionLabel}>
                      <CodeBracketsIcon size={12} />
                      <Text style={styles.sectionLabelTitle}>Agent Processes</Text>
                      <View style={[styles.ocIndicator, {
                        backgroundColor: sysInfo?.opencode_active ? "#10B981" : "#6F7682",
                      }]} />
                    </View>
                    <View className="proc-list" style={{ marginTop: 8 }}>
                      {(sysInfo?.processes || []).slice(0, 4).map((proc, idx) => {
                        const cmdLower = (proc.cmd || "").toLowerCase();
                        const isOC = cmdLower.includes("opencode") || cmdLower.includes("codex");
                        const isSupv = cmdLower.includes("supervisor") || cmdLower.includes("office.py") || cmdLower.includes("main.py");
                        const icon = isOC ? "🤖" : isSupv ? "🔧" : "⚙️";
                        const bClass = proc.cpu > 5 ? "active" : "idle";
                        const bLabel = proc.cpu > 5 ? "ACTIVE" : "IDLE";

                        return (
                          <View key={idx} className="proc-item" style={styles.procItem}>
                            <Text className="proc-icon" style={styles.procIcon}>{icon}</Text>
                            <View className="proc-info" style={styles.procInfo}>
                              <Text className="proc-name" style={styles.procName} numberOfLines={1}>{proc.cmd}</Text>
                              <Text className="proc-cpu" style={styles.procCpu}>
                                PID:{proc.pid} · CPU:{(Number(proc.cpu) || 0).toFixed(1)}% · MEM:{(Number(proc.mem) || 0).toFixed(1)}%
                              </Text>
                            </View>
                            <Text className={`proc-badge ${bClass}`} style={[styles.procBadge, bClass === "active" ? styles.procBadgeActive : styles.procBadgeIdle]}>
                              {bLabel}
                            </Text>
                          </View>
                        );
                      })}
                      {(sysInfo?.processes || []).length === 0 && (
                        <Text style={styles.emptyText}>No running processes found</Text>
                      )}
                    </View>
                  </View>

                  {/* Native Services launchd list */}
                  <View style={styles.sidebarSection}>
                    <View style={styles.sectionLabel}>
                      <LightningIcon size={12} />
                      <Text style={styles.sectionLabelTitle}>Native Services</Text>
                    </View>
                    <View className="proc-list" style={{ marginTop: 8 }}>
                      {(sysInfo?.native_services || []).slice(0, 4).map((srv, idx) => {
                        const isActive = srv.pid !== "-";
                        return (
                          <View key={idx} className="proc-item" style={styles.procItem}>
                            <Text className={`proc-badge ${isActive ? "active" : "idle"}`} style={[styles.procBadge, isActive ? styles.procBadgeActive : styles.procBadgeIdle]}>
                              {isActive ? "RUNNING" : "STOPPED"}
                            </Text>
                            <View className="proc-info" style={styles.procInfo}>
                              <Text className="proc-name" style={styles.procName} numberOfLines={1}>{srv.name}</Text>
                              <Text className="proc-cpu" style={styles.procCpu}>
                                {isActive ? `PID: ${srv.pid}` : `Exit Code: ${srv.status}`}
                              </Text>
                            </View>
                          </View>
                        );
                      })}
                      {(sysInfo?.native_services || []).length === 0 && (
                        <Text style={styles.emptyText}>No Agent Control services found.</Text>
                      )}
                    </View>
                  </View>

                  {/* CLI Tools Status */}
                  <View style={styles.sidebarSectionAlt}>
                    <View style={styles.sectionLabel}>
                      <DocumentIcon size={12} />
                      <Text style={styles.sectionLabelTitle}>CLI Tools</Text>
                      <Pressable onPress={() => { refetchSysInfo(); refetchCliStatus(); }} style={styles.sectionReloadBtn}>
                        <RefreshIcon size={10} />
                      </Pressable>
                    </View>
                    <View className="cli-status-list" style={{ marginTop: 8 }}>
                      {cliStatus.map((tool) => {
                        const isInstalling = installingToolId === tool.id;
                        return (
                          <View key={tool.id} className="cli-status-row" style={styles.cliStatusRow}>
                            <Text className="cli-name" style={styles.cliName}>{tool.name || tool.id}</Text>
                            {tool.installed ? (
                              <Text className="cli-badge cli-installed" style={styles.cliBadgeInstalled}>✓</Text>
                            ) : (
                              <Pressable
                                className="btn btn-tiny btn-install-cli"
                                style={[styles.cliInstallBtn, isInstalling && { opacity: 0.5 }]}
                                onPress={() => !isInstalling && handleInstallCli(tool.id)}
                                disabled={isInstalling}
                              >
                                {isInstalling ? (
                                  <ActivityIndicator size="small" color="#81ECFF" />
                                ) : (
                                  <Text style={styles.cliInstallBtnText}>INSTALL</Text>
                                )}
                              </Pressable>
                            )}
                          </View>
                        );
                      })}
                    </View>
                  </View>

                  {/* Sessions */}
                  <View style={styles.sidebarSection}>
                    <View style={styles.sectionLabel}>
                      <ClockIcon size={12} />
                      <Text style={styles.sectionLabelTitle}>Sessions</Text>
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
                            onPress={() => openModal("agent-dossier", { id: a.id })}
                          >
                            <Text style={styles.sessionName} numberOfLines={1}>{a.id}</Text>
                            <Text style={styles.sessionId} numberOfLines={1}>{state?.task_id || a.id.slice(0, 12) + "..."}</Text>
                            <View style={styles.sessionMeta}>
                              <Text style={styles.sessionMetaText}>{(state?.history || []).length} events</Text>
                              <Text style={[styles.sessionMetaText, { color: isActive ? "#10B981" : "#8899AA" }]}>
                                {isActive ? "active" : "idle"}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}
                      {agents.length === 0 && (
                        <Text style={styles.emptyText}>No active sessions</Text>
                      )}
                    </View>
                  </View>

                  {/* Git Status */}
                  <View style={styles.sidebarSectionAlt}>
                    <View style={styles.sectionLabel}>
                      <GitBranchIcon size={12} />
                      <Text style={styles.sectionLabelTitle}>Git Status</Text>
                    </View>
                    <View style={{ marginTop: 8 }}>
                      {gitProjects.map((proj, idx) => (
                        <View key={idx} style={styles.gitBox}>
                          <Text style={styles.gitBranch}>⎇ {proj.branch || "main"}</Text>
                          <Text style={styles.gitName} numberOfLines={1}>{proj.name}</Text>
                          <View style={styles.gitStatRow}>
                            <Text style={styles.gitStat}>CHANGED</Text>
                            <Text style={[styles.gitStat, { color: "#10B981" }]}>synced</Text>
                          </View>
                          <Text style={styles.gitPath} numberOfLines={1}>{proj.repo}</Text>
                        </View>
                      ))}
                      {gitProjects.length === 0 && (
                        <Text style={styles.emptyText}>No workspaces registered</Text>
                      )}
                    </View>
                  </View>
                </QueryState>

              </ScrollView>
            )}

            {isDesktop && sidebarOpen && (
              <View
                id="left-resizer"
                className="panel-resizer"
                style={styles.resizer}
                {...Platform.select({
                  web: { onMouseDown: handleLeftMouseDown } as any,
                  default: {}
                })}
              />
            )}

            {/* 2. MIDDLE AREA: Floor grid + Desks 3D Grid + Event Log terminal */}
            <View className="viewport" style={styles.mainViewport}>
              <QueryState
                isLoading={agentsLoading || statesLoading}
                error={agentsError || statesError}
                isEmpty={agents.length === 0}
                emptyMessage="No agents connected to the control plane"
                onRetry={() => {
                  refetchSysInfo();
                  refetchCliStatus();
                }}
              >
              <View className="scene-area" style={styles.sceneArea}>
                <View className="scene-bg" style={StyleSheet.absoluteFill} />
                <View className="floor-grid" style={StyleSheet.absoluteFill} />
                <View className="scanline-overlay" style={StyleSheet.absoluteFill} />

                {/* Active Indicator */}
                <View className="sys-badge" style={styles.sysActiveBadge}>
                  <View style={styles.pulseDot} />
                  <Text style={styles.sysActiveLabel}>SYS_ACTIVE</Text>
                  <Text style={styles.sysActiveValue}>: TRUE</Text>
                </View>

                {/* Clock Widget — top right */}
                <View className="clock-widget" style={styles.clockWidget}>
                  <Text style={styles.clockLabel}>UTC TIME</Text>
                  <Text style={[styles.clockTime, isMobile && { fontSize: 20 }]}>{utcTime || "00:00:00"}</Text>
                  <Text style={styles.clockDate}>{utcDate || "---"}</Text>
                </View>

                {/* 3D Desks cluster */}
                <ScrollView
                  className="desk-scroll-wrapper"
                  contentContainerStyle={{ paddingBottom: 64, paddingTop: 80 }}
                  showsHorizontalScrollIndicator={false}
                >
                  <DeskGrid />
                </ScrollView>

                {/* Rest Area (plant + couch) */}
                <View className="rest-area" style={styles.restArea}>
                  <Text style={styles.plant}>🌿</Text>
                  <View className="couch" style={styles.couch} />
                  <Text style={styles.breakZoneText}>BREAK ZONE</Text>
                </View>
              </View>

              {/* LIVE EVENT LOG TERMINAL */}
              <View className="event-log" style={[styles.eventLog, isMobile && styles.eventLogMobile]}>
                  <View className="log-header" style={styles.logHeader}>
                    <View className="log-title" style={styles.logTitle}>
                      <Text style={{ color: "#81ECFF", marginRight: 6 }}>⚡</Text>
                      <Text style={styles.logTitleText}>Event Log</Text>
                      <Text style={styles.logCountText}>{filteredLogs.length} events</Text>
                    </View>
                    <View className="log-controls" style={styles.logControls}>
                      <Pressable
                        className={`filter-pill ${activeLogFilter === "all" ? "active" : ""}`}
                        style={[styles.filterPill, activeLogFilter === "all" && styles.filterPillActive]}
                        onPress={() => setActiveLogFilter("all")}
                      >
                        <Text style={[styles.filterPillText, activeLogFilter === "all" && { color: "#81ECFF" }]}>ALL</Text>
                      </Pressable>
                      <Pressable
                        className={`filter-pill yellow ${activeLogFilter === "pre" ? "active" : ""}`}
                        style={[styles.filterPill, activeLogFilter === "pre" && styles.filterPillActivePre]}
                        onPress={() => setActiveLogFilter("pre")}
                      >
                        <Text style={[styles.filterPillText, activeLogFilter === "pre" && { color: "#ECC94B" }]}>PRE</Text>
                      </Pressable>
                      <Pressable
                        className={`filter-pill green ${activeLogFilter === "post" ? "active" : ""}`}
                        style={[styles.filterPill, activeLogFilter === "post" && styles.filterPillActivePost]}
                        onPress={() => setActiveLogFilter("post")}
                      >
                        <Text style={[styles.filterPillText, activeLogFilter === "post" && { color: "#10B981" }]}>POST</Text>
                      </Pressable>
                      <Pressable
                        className={`filter-pill blue ${activeLogFilter === "sub" ? "active" : ""}`}
                        style={[styles.filterPill, activeLogFilter === "sub" && styles.filterPillActiveSub]}
                        onPress={() => setActiveLogFilter("sub")}
                      >
                        <Text style={[styles.filterPillText, activeLogFilter === "sub" && { color: "#63B3ED" }]}>AGENT</Text>
                      </Pressable>

                      <TextInput
                        className="log-search"
                        style={styles.logSearchInput}
                        value={logSearch}
                        onChangeText={setLogSearch}
                        placeholder="🔍 filter logs..."
                        placeholderTextColor="rgba(165, 171, 184, 0.4)"
                        autoCapitalize="none"
                        autoCorrect={false}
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
                      let tagColor = "#A5ABB8";
                      if (log.tagClass === "pre") tagColor = "#ECC94B";
                      else if (log.tagClass === "post") tagColor = "#10B981";
                      else if (log.tagClass === "sub") tagColor = "#63B3ED";

                      return (
                        <View key={index} className="log-row" style={styles.logRow}>
                          <Text style={styles.logTs}>{log.ts}</Text>
                          <Text style={[styles.logTag, { color: tagColor }]}>{log.tagText}</Text>
                          <Text style={[styles.logAgentName, { color: log.color }]}>@{log.id}...</Text>
                          <Text style={styles.logMsg} numberOfLines={1}>{log.m}</Text>
                        </View>
                      );
                    })}
                    {filteredLogs.length === 0 && (
                      <Text style={styles.emptyText}>No matching log event data stream</Text>
                    )}
                  </ScrollView>
                </View>
              </QueryState>
            </View>

            {/* Right Panel drag Resizer */}
            {isDesktop && rightSidebarOpen && (
              <View
                id="right-resizer"
                className="panel-resizer"
                style={styles.resizer}
                {...Platform.select({
                  web: { onMouseDown: handleRightMouseDown } as any,
                  default: {}
                })}
              />
            )}

            {/* 3. RIGHT COL: sidebar-right always visible on desktop showing Agent State list */}
            {isDesktop && rightSidebarOpen && (
              <View className="sidebar-right" style={[styles.rightSidebar, { width: rightWidth, minWidth: rightWidth, maxWidth: rightWidth, flexShrink: 0 }]}>
                <View className="agent-panel-header" style={styles.rightSidebarHeader}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <LightningIcon size={12} />
                    <Text style={styles.rightSidebarTitle}>Agent State</Text>
                  </View>
                  <Text style={styles.rightSidebarActiveCount}>
                    <Text style={{ color: "#81ECFF" }}>{activeCount}</Text> active
                  </Text>
                </View>
                <ScrollView className="agents-list" style={styles.rightSidebarList} showsVerticalScrollIndicator={false}>
                  {agents.map((a, idx) => {
                    const state = agentStates.get(a.id);
                    const isActive = state?.active || false;
                    const status = (state?.status || "Offline").toLowerCase();
                    const color = a.color || "#81ECFF";

                    let statusLabel = "STANDBY";
                    let badgeColor = "#FFD709"; // yellow
                    if (!isActive) {
                      statusLabel = "OFFLINE";
                      badgeColor = "#FF716C";
                    } else if (status === "working") {
                      statusLabel = "WORKING";
                      badgeColor = "#10B981";
                    } else if (status === "blocked") {
                      statusLabel = "BLOCKED";
                      badgeColor = "#FF716C";
                    }

                    const avatarUrl = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${encodeURIComponent(
                      a.id
                    )}&backgroundColor=0a1520&radius=4&size=48`;

                    return (
                      <Pressable
                        key={a.id}
                        className={`agent-card ${status === "blocked" ? "blocked" : ""}`}
                        style={styles.agentCard}
                        onPress={() => openModal("agent-dossier", { id: a.id })}
                      >
                        <View className="desk-badge" style={styles.deskBadge}>
                          <Text style={styles.deskBadgeText}>D{idx + 1}</Text>
                        </View>
                        <View style={styles.cardInner}>
                          <View style={styles.cardTop}>
                            <Image source={{ uri: avatarUrl }} style={styles.cardAvatar} />
                            <View style={styles.cardInfo}>
                              <Text style={styles.cardName}>{a.id}</Text>
                              <Text style={styles.cardRole} numberOfLines={1}>{a.role || "Agent"}</Text>
                              <View style={[styles.cardBadges, { backgroundColor: badgeColor + "15", borderColor: badgeColor }]}>
                                <Text style={[styles.cardBadgeText, { color: badgeColor }]}>{statusLabel.toUpperCase()}</Text>
                              </View>
                            </View>
                          </View>
                          <View style={styles.cardTask}>
                            <Text style={styles.cardTaskText} numberOfLines={2}>
                              <Text style={styles.cardArrow}>▹</Text>
                              {state?.task || "Awaiting directives..."}
                            </Text>
                          </View>
                          {isActive && state?.task_id ? (
                            <View style={styles.cardFile}>
                              <Text style={styles.cardFileText}>&gt;_ {state.task_id}</Text>
                            </View>
                          ) : null}
                          <View style={styles.cardIconRow}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                              <GlobeIcon size={8} color={isActive ? "#10B981" : "#6F7682"} />
                              <Text style={[styles.iconStat, isActive && { color: "#10B981" }]}>
                                {isActive ? "ACTIVE" : "OFFLINE"}
                              </Text>
                            </View>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                              <DocumentIcon size={8} color={(state?.history || []).length > 0 ? "#10B981" : "#6F7682"} />
                              <Text style={[styles.iconStat, (state?.history || []).length > 0 && { color: "#10B981" }]}>
                                {(state?.history || []).length} done
                              </Text>
                            </View>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                              <LockIcon size={8} color={isActive ? "#ECC94B" : "#6F7682"} />
                              <Text style={[styles.iconStat, isActive && { color: "#ECC94B" }]}>
                                {isActive ? "LOCK_OK" : "UNSECURED"}
                              </Text>
                            </View>
                          </View>
                          <View style={styles.cardMetaRow}>
                            <Text style={styles.cardMetaText}>ROOM: {(state?.room || "WORKSPACE").toUpperCase()}</Text>
                            <Text style={styles.cardMetaText}>CMD: {(state?.status || "OFFLINE").toUpperCase()}</Text>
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

      {/* FOOTER */}
      <View className="app-footer" style={[styles.footer, isMobile && styles.footerMobile]}>
          <View style={[styles.footerRow, isMobile && styles.footerRowMobile]}>
            <View style={styles.footerStat}>
              <Text style={styles.footerLabel}>HEALTH:</Text>
              <Text style={[styles.footerVal, health === "OPTIMAL" ? styles.footerValGreen : styles.footerValYellow]}>
                {health}
              </Text>
            </View>
            <View style={styles.footerStat}>
              <Text style={styles.footerLabel}>ACTIVE:</Text>
              <Text style={[styles.footerVal, styles.footerValCyan]}>{activeCount}</Text>
            </View>
            <View style={styles.footerStat}>
              <Text style={styles.footerLabel}>WORKING:</Text>
              <Text style={[styles.footerVal, styles.footerValWhite]}>{workingCount}</Text>
            </View>
            <View style={styles.footerStat}>
              <Text style={styles.footerLabel}>BLOCKED:</Text>
              <Text style={[styles.footerVal, styles.footerValWhite]}>{blockedCount}</Text>
            </View>
            <View style={styles.footerStat}>
              <Text style={styles.footerLabel}>EVENTS:</Text>
              <Text style={[styles.footerVal, styles.footerValCyan]}>{eventsCount}</Text>
            </View>

          </View>
          <View style={[styles.footerRow, isMobile && styles.footerRowMobile]}>
            <View style={styles.footerStat}>
              <Text style={styles.footerLabel}>THREAT:</Text>
              <View style={styles.threatBars}>
                <View style={[styles.threatBar, styles.threatBarOn, threatLevel === "CRITICAL" && { backgroundColor: "#FF716C" }]} />
                <View style={[styles.threatBar, threatLevel === "CRITICAL" ? [styles.threatBarOn, { backgroundColor: "#FF716C" }] : styles.threatBarOff]} />
                <View style={[styles.threatBar, styles.threatBarOff]} />
              </View>
              <Text style={[styles.footerVal, threatLevel === "CRITICAL" ? styles.footerValRed : styles.footerValGreen]}>
                {threatLevel}
              </Text>
            </View>
            <View style={styles.footerSep} />
            <View style={styles.footerStat}>
              <Text style={styles.footerLabel}>CONTACT:</Text>
              <Pressable onPress={() => Linking.openURL("mailto:serifcolakel0@gmail.com")}>
                <Text style={[styles.footerVal, styles.footerValWhite, { textDecorationLine: "underline", textDecorationColor: "rgba(255,255,255,0.3)" }]}>serifcolakel0@gmail.com</Text>
              </Pressable>
            </View>
            <View style={styles.footerSep} />
            <View style={styles.footerStat}>
              <Text style={styles.footerLabel}>UTC:</Text>
              <Text style={[styles.footerVal, styles.footerValWhite]}>{utcTime || "00:00:00"}</Text>
            </View>
          </View>
        </View>

      {/* Modals are rendered via ModalRenderer in _layout.tsx */}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#080F18",
  },
  statusBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 8,
    backgroundColor: "#0C141E",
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
    fontSize: 12,
    color: "#8899AA",
  },
  statusRight: {
    fontSize: 12,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
  },
  workspace: {
    flex: 1,
  },
  layoutRow: {
    flexDirection: "row",
    flex: 1,
    // @ts-ignore — overflow:hidden is valid on web for flex containers
    overflow: "hidden",
  },
  layoutCol: {
    flexDirection: "column",
    flex: 1,
  },
  leftSidebar: {
    backgroundColor: "#0C141E",
    borderRightWidth: 1,
    borderRightColor: "rgba(255, 255, 255, 0.05)",
  },
  leftSidebarMobile: {
    height: 180,
    backgroundColor: "#0C141E",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
  },
  sidebarTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#81ECFF",
    textTransform: "uppercase",
    letterSpacing: 1.8,
    marginBottom: 14,
    fontFamily: "Space Grotesk",
  },
  sidebarSection: {
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  sidebarSectionAlt: {
    paddingHorizontal: 16,
    paddingVertical: 18,
    backgroundColor: "#080F18",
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
    backgroundColor: "#080F18",
  },
  githubName: {
    fontSize: 12,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "Inter",
  },
  githubLogin: {
    fontSize: 12,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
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
    fontSize: 12,
    fontWeight: "700",
    color: "#FF716C",
    fontFamily: "JetBrains Mono",
  },
  githubLoginBtn: {
    backgroundColor: "#24292e",
    borderRadius: 6,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  githubLoginText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "JetBrains Mono",
  },
  sidebarCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0C141E",
    padding: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.04)",
    gap: 8,
  },
  sidebarCardActive: {
    borderColor: "#81ECFF",
    backgroundColor: "rgba(129, 236, 255, 0.05)",
  },
  sidebarEmoji: {
    fontSize: 16,
  },
  sidebarName: {
    fontSize: 12,
    fontWeight: "600",
    color: "#E8EEFC",
    fontFamily: "JetBrains Mono",
  },
  sidebarSub: {
    fontSize: 12,
    color: "#8899AA",
  },
  monitorRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 5,
  },
  monitorKey: {
    fontSize: 12,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  monitorValue: {
    fontSize: 12,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "JetBrains Mono",
  },
  barTrack: {
    height: 5,
    backgroundColor: "#1D2634",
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
    backgroundColor: "#1D2634",
    gap: 10,
  },
  procIcon: {
    fontSize: 14,
    flexShrink: 0,
  },
  procInfo: {
    flex: 1,
    minWidth: 0,
  },
  procName: {
    fontSize: 12,
    fontFamily: "JetBrains Mono",
    color: "#A5ABB8",
  },
  procCpu: {
    fontSize: 12,
    fontFamily: "JetBrains Mono",
    color: "#6F7682",
    marginTop: 2,
  },
  procBadge: {
    fontSize: 12,
    fontFamily: "Space Grotesk",
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    paddingHorizontal: 5,
    paddingVertical: 1,
    flexShrink: 0,
  },
  procBadgeActive: {
    backgroundColor: "rgba(129, 236, 255, 0.12)",
    color: "#81ECFF",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
  },
  procBadgeIdle: {
    backgroundColor: "#222D3B",
    color: "#6F7682",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  cliStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
    fontSize: 12,
  },
  cliName: {
    fontWeight: "500",
    color: "#E8EEFC",
    fontSize: 12,
    fontFamily: "Inter",
  },
  cliBadgeInstalled: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#10B981",
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 20,
    fontFamily: "Space Grotesk",
    overflow: "hidden",
  },
  cliInstallBtn: {
    fontSize: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "#81ECFF",
    backgroundColor: "transparent",
  },
  cliInstallBtnText: {
    fontSize: 12,
    fontFamily: "Space Grotesk",
    color: "#81ECFF",
    fontWeight: "700",
  },
  gitBox: {
    backgroundColor: "rgba(0, 0, 0, 0.25)",
    padding: 10,
  },
  gitBranch: {
    color: "#10B981",
    marginBottom: 6,
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
    fontSize: 12,
  },
  gitName: {
    fontSize: 12,
    color: "#A5ABB8",
    fontFamily: "JetBrains Mono",
    fontWeight: "600",
    marginVertical: 2,
  },
  gitPath: {
    fontSize: 12,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
  },
  gitStatRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginVertical: 2,
  },
  gitStat: {
    fontSize: 12,
    fontFamily: "JetBrains Mono",
    color: "#A5ABB8",
  },
  sectionLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1.8,
    textTransform: "uppercase",
    color: "#6F7682",
    marginBottom: 14,
    fontFamily: "Space Grotesk",
  },
  sectionLabelIcon: {
    color: "#81ECFF",
    flexShrink: 0,
    fontSize: 12,
  },
  sectionLabelTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#6F7682",
    textTransform: "uppercase",
    letterSpacing: 1.8,
    fontFamily: "Space Grotesk",
  },
  sectionLabelBadge: {
    marginLeft: "auto" as any,
    fontSize: 12,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
    backgroundColor: "rgba(129, 236, 255, 0.1)",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 3,
  },
  sectionReloadBtn: {
    marginLeft: "auto" as any,
    padding: 2,
  },
  sectionReloadText: {
    fontSize: 12,
    color: "#81ECFF",
    opacity: 0.7,
  },
  ocIndicator: {
    marginLeft: "auto" as any,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#6F7682",
  },
  sessionItem: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    cursor: "pointer",
    marginBottom: 4,
  },
  sessionItemActive: {
    backgroundColor: "rgba(129, 236, 255, 0.06)",
    borderLeftWidth: 2,
    borderLeftColor: "#81ECFF",
    paddingLeft: 10,
  },
  sessionName: {
    fontSize: 12,
    fontWeight: "600",
    color: "#E8EEFC",
    fontFamily: "Inter",
  },
  sessionId: {
    fontSize: 12,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
    marginTop: 2,
  },
  sessionMeta: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 6,
  },
  sessionMetaText: {
    fontSize: 12,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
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
    fontSize: 12,
    fontFamily: "Space Grotesk",
    color: "rgba(129, 236, 255, 0.4)",
    letterSpacing: 2,
    textTransform: "uppercase",
    marginBottom: 4,
  },
  clockTime: {
    fontSize: 28,
    fontFamily: "JetBrains Mono",
    fontWeight: "700",
    color: "#81ECFF",
    letterSpacing: 2,
    lineHeight: 32,
    ...({ textShadow: "0px 0px 12px rgba(129, 236, 255, 0.5)" } as any),
  },
  clockDate: {
    fontSize: 12,
    fontFamily: "JetBrains Mono",
    color: "#6F7682",
    letterSpacing: 1.5,
    marginTop: 6,
  },
  mainViewport: {
    flex: 1,
    minWidth: 0,
    backgroundColor: "#020810",
  },
  sceneArea: {
    flex: 1,
    position: "relative",
    overflow: "hidden",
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
    boxShadow: "0px 0px 15px rgba(129, 236, 255, 0.1)",
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#81ECFF",
  },
  sysActiveLabel: {
    fontSize: 12,
    color: "#81ECFF",
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
  },
  sysActiveValue: {
    fontSize: 12,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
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
    fontSize: 24,
    ...({ textShadow: "0px 0px 8px rgba(16, 185, 129, 0.4)" } as any),
  },
  couch: {
    width: 70,
    height: 30,
    backgroundColor: "rgba(40, 30, 60, 0.8)",
    borderWidth: 1,
    borderColor: "rgba(100, 80, 160, 0.3)",
    transform: [{ perspective: 400 }, { rotateX: "60deg" }, { rotateZ: "-45deg" }],
    boxShadow: "0px 0px 15px rgba(100, 80, 160, 0.15)",
  },
  breakZoneText: {
    fontSize: 12,
    fontFamily: "JetBrains Mono",
    color: "rgba(100, 80, 160, 0.5)",
    marginTop: 4,
    textAlign: "center",
  },
  eventLog: {
    height: 220,
    flexShrink: 0,
    backgroundColor: "#0C141E",
    borderTopWidth: 1,
    borderTopColor: "rgba(129, 236, 255, 0.06)",
  },
  eventLogMobile: {
    height: 160,
    flexShrink: 0,
    backgroundColor: "#0C141E",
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
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1.5,
    color: "#6F7682",
    fontFamily: "Space Grotesk",
  },
  logCountText: {
    fontSize: 12,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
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
    backgroundColor: "#1D2634",
    cursor: "pointer" as any,
  },
  filterPillActive: {
    backgroundColor: "rgba(129, 236, 255, 0.12)",
    borderWidth: 0.5,
    borderColor: "#81ECFF",
    boxShadow: "0px 0px 8px rgba(129, 236, 255, 0.15)",
  },
  filterPillActivePre: {
    backgroundColor: "rgba(236, 201, 75, 0.12)",
    borderWidth: 0.5,
    borderColor: "#ECC94B",
    boxShadow: "0px 0px 8px rgba(236, 201, 75, 0.15)",
  },
  filterPillActivePost: {
    backgroundColor: "rgba(16, 185, 129, 0.12)",
    borderWidth: 0.5,
    borderColor: "#10B981",
    boxShadow: "0px 0px 8px rgba(16, 185, 129, 0.15)",
  },
  filterPillActiveSub: {
    backgroundColor: "rgba(99, 179, 237, 0.12)",
    borderWidth: 0.5,
    borderColor: "#63B3ED",
    boxShadow: "0px 0px 8px rgba(99, 179, 237, 0.15)",
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
    letterSpacing: 0.8,
  },
  logSearchInput: {
    backgroundColor: "#1D2634",
    paddingHorizontal: 10,
    paddingVertical: 3,
    fontSize: 12,
    color: "#A5ABB8",
    fontFamily: "JetBrains Mono",
    width: 140,
  },
  logBody: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontFamily: "JetBrains Mono",
    fontSize: 12,
  },
  logRow: {
    flexDirection: "row",
    gap: 12,
    paddingVertical: 3,
    alignItems: "baseline",
  },
  logTs: {
    fontSize: 12,
    color: "#6F7682",
    opacity: 0.5,
    fontFamily: "JetBrains Mono",
    flexShrink: 0,
  },
  logTag: {
    fontSize: 12,
    fontFamily: "JetBrains Mono",
    fontWeight: "700",
    flexShrink: 0,
    width: 100,
  },
  logAgentName: {
    fontSize: 12,
    fontFamily: "JetBrains Mono",
    fontWeight: "600",
    width: 70,
    flexShrink: 0,
    opacity: 0.7,
  },
  logMsg: {
    fontSize: 12,
    color: "#A5ABB8",
    fontFamily: "JetBrains Mono",
    flex: 1,
  },
  rightSidebar: {
    backgroundColor: "#0C141E",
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
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1.5,
    textTransform: "uppercase",
    color: "#6F7682",
    fontFamily: "Space Grotesk",
  },
  rightSidebarActiveCount: {
    fontSize: 12,
    color: "#A5ABB8",
    fontFamily: "JetBrains Mono",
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
  deskBadge: {
    position: "absolute",
    top: 0,
    right: 0,
    backgroundColor: "#1D2634",
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontFamily: "JetBrains Mono",
    fontSize: 12,
    color: "#6F7682",
  },
  deskBadgeText: {
    fontSize: 12,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
    fontWeight: "700",
  },
  cardInner: {
    padding: 14,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 10,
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
    fontSize: 13,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "Space Grotesk",
  },
  cardRole: {
    fontSize: 12,
    color: "#6F7682",
    fontFamily: "Inter",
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
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    fontFamily: "Space Grotesk",
  },
  cardTask: {
    marginTop: 0,
    marginBottom: 10,
  },
  cardTaskText: {
    fontSize: 12,
    color: "#A5ABB8",
    lineHeight: 15,
    fontFamily: "Inter",
  },
  cardArrow: {
    color: "#81ECFF",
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
    fontSize: 12,
    fontFamily: "JetBrains Mono",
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
    fontSize: 12,
    fontFamily: "JetBrains Mono",
    color: "#6F7682",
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
    fontSize: 12,
    fontFamily: "JetBrains Mono",
    color: "#6F7682",
  },
  resizer: {
    width: 6,
    cursor: "col-resize" as any,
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
    fontFamily: "JetBrains Mono",
    fontSize: 12,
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
    color: "#6F7682",
  },
  footerLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
  },
  footerVal: {
    fontSize: 12,
    fontFamily: "JetBrains Mono",
    marginLeft: 6,
    fontWeight: "700",
  },
  footerValGreen: {
    color: "#10B981",
  },
  footerValYellow: {
    color: "#ECC94B",
  },
  footerValRed: {
    color: "#FF716C",
  },
  footerValCyan: {
    color: "#81ECFF",
  },
  footerValWhite: {
    color: "#E8EEFC",
  },
  footerSep: {
    width: 1,
    height: 12,
    backgroundColor: "#1D2634",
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
    backgroundColor: "#10B981",
  },
  threatBarOff: {
    backgroundColor: "#1D2634",
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: "#8899AA",
  },
  errorIcon: {
    fontSize: 32,
    color: "#FF716C",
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
    fontSize: 14,
    color: "#FF716C",
    textAlign: "center",
  },
  retryText: {
    fontSize: 13,
    color: "#81ECFF",
    marginTop: 8,
  },
  configureBtn: {
    backgroundColor: "rgba(129, 236, 255, 0.08)",
    borderColor: "#81ECFF",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 10,
  },
  configureBtnText: {
    color: "#81ECFF",
    fontSize: 13,
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
  },
  emptyText: {
    fontSize: 12,
    color: "rgba(136, 153, 170, 0.5)",
    fontFamily: "JetBrains Mono",
    textAlign: "center",
    paddingVertical: 4,
  },
});
