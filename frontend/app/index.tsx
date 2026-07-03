import { useEffect, useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  useWindowDimensions,
  ScrollView,
  Modal,
  Pressable,
  Image,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import {
  getAgents,
  getAgentStates,
  setApiBaseUrl,
  getSysInfo,
  getCliInstallStatus,
  getGitProjects,
} from "@/services/api";
import { sseClient } from "@/services/sse";
import { getItem } from "@/utils/storage";
import Header from "@/components/layout/Header";
import DeskGrid from "@/components/desks/DeskGrid";
import AgentDossier from "@/components/panels/AgentDossier";
import type { Agent, AgentState, SysInfo, ToolStatus, GitProject } from "@/types";

type ConnStatus = "connected" | "disconnected" | "reconnecting";

interface GitHubUser {
  login: string;
  name?: string;
  avatar?: string;
}

export default function Dashboard() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 992; // Large tablet or desktop web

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

  const selectedAgentId = useUiStore((s) => s.selectedAgentId);
  const selectAgent = useUiStore((s) => s.selectAgent);
  const openModal = useUiStore((s) => s.openModal);
  const [connStatus, setConnStatus] = useState<ConnStatus>("disconnected");

  // System Monitor stats states
  const [sysInfo, setSysInfoData] = useState<SysInfo | null>(null);
  const [cliStatus, setCliStatusData] = useState<ToolStatus[]>([]);
  const [gitProjects, setGitProjects] = useState<GitProject[]>([]);
  const [utcTime, setUtcTime] = useState("");
  const [utcDate, setUtcDate] = useState("");

  // GitHub Auth session states
  const [ghUser, setGhUser] = useState<GitHubUser | null>(null);

  const fetchAgents = useCallback(async () => {
    setLoading(true);
    try {
      const [agentsData, statesData] = await Promise.all([
        getAgents(),
        getAgentStates().catch(() => [] as AgentState[]),
      ]);
      setAgents(agentsData);
      setAgentStates(statesData);
      useAgentStore.getState().setError(null);
    } catch {
      useAgentStore.getState().setError("Failed to connect to control plane");
    } finally {
      setLoading(false);
    }
  }, [setAgents, setAgentStates, setLoading]);

  const fetchSystemData = useCallback(async () => {
    try {
      const [info, clis, projects] = await Promise.all([
        getSysInfo().catch(() => null),
        getCliInstallStatus().catch(() => []),
        getGitProjects().catch(() => []),
      ]);
      if (info) setSysInfoData(info);
      if (clis) setCliStatusData(clis);
      if (projects) setGitProjects(projects);
    } catch {
      // Fail silently in background poll
    }
  }, []);

  // Update Clock every second
  useEffect(() => {
    const updateClock = () => {
      const d = new Date();
      const timeStr = d.toUTCString().slice(17, 25);
      const dateStr = d.toUTCString().slice(0, 16).toUpperCase();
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

  // Load connection URL & sync SSE stream on mount
  useEffect(() => {
    async function initConnection() {
      const storedUrl = await getItem("server_url");
      if (storedUrl) {
        setApiBaseUrl(storedUrl);
        sseClient.setApiBaseUrl(storedUrl);
      }

      // Fetch initial state
      await fetchAgents();
      await fetchSystemData();

      // Connect to SSE stream
      sseClient.connect();
    }

    initConnection();

    const unsubState = sseClient.onAgentState((state) => {
      updateAgentState(state);
    });
    const unsubStatus = sseClient.onStatusChange((status) => {
      setConnStatus(status);
    });

    // Start background system info polling
    const sysPollInterval = setInterval(fetchSystemData, 5000);

    return () => {
      unsubState();
      unsubStatus();
      clearInterval(sysPollInterval);
      sseClient.disconnect();
    };
  }, [fetchAgents, fetchSystemData, updateAgentState]);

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

      {/* Top Status Bar indicator */}
      <View style={styles.statusBar}>
        <View style={styles.statusLeft}>
          <View style={[styles.connDot, { backgroundColor: connColor }]} />
          <Text style={styles.connText}>{connLabel}</Text>
        </View>
        <Text style={styles.statusRight}>
          {agents.length} agent{agents.length !== 1 ? "s" : ""} registered
        </Text>
      </View>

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
            <Text style={styles.retryText} onPress={fetchAgents}>
              Tap to retry connection
            </Text>
          </View>
        ) : (
          <View style={styles.layoutRow}>
            {/* 1. LEFT SIDEBAR: System Monitor sidebar scroll */}
            {isDesktop && (
              <ScrollView style={styles.leftSidebar} showsVerticalScrollIndicator={false}>
                {/* GitHub Authentication */}
                <Text style={styles.sidebarTitle}>Authentication</Text>
                <View style={[styles.sidebarSection, styles.sidebarSectionAlt]}>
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
                      <Text style={styles.githubLoginText}>Login with GitHub</Text>
                    </Pressable>
                  )}
                </View>

                {/* Agent list */}
                <Text style={styles.sidebarTitle}>Agent Nodes</Text>
                <View style={styles.sidebarSection}>
                  {agents.map((a) => (
                    <Pressable
                      key={a.id}
                      style={[styles.sidebarCard, selectedAgentId === a.id && styles.sidebarCardActive]}
                      onPress={() => selectAgent(a.id)}
                    >
                      <Text style={styles.sidebarEmoji}>{a.emoji || "🤖"}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.sidebarName} numberOfLines={1}>
                          {a.id}
                        </Text>
                        <Text style={styles.sidebarSub} numberOfLines={1}>
                          {agentStates.get(a.id)?.status || "Offline"}
                        </Text>
                      </View>
                    </Pressable>
                  ))}
                </View>

                {/* System usage monitor */}
                <Text style={[styles.sidebarTitle, { marginTop: 14 }]}>System Monitor</Text>
                <View style={styles.sidebarSection}>
                  <View style={styles.monitorRow}>
                    <Text style={styles.monitorKey}>RAM</Text>
                    <Text style={styles.monitorValue}>{sysInfo?.ram_pct || 0}%</Text>
                  </View>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${sysInfo?.ram_pct || 0}%`, backgroundColor: "#81ECFF" }]} />
                  </View>

                  <View style={[styles.monitorRow, { marginTop: 8 }]}>
                    <Text style={styles.monitorKey}>CPU</Text>
                    <Text style={[styles.monitorValue, { color: "#10B981" }]}>{sysInfo?.cpu_pct || 0}%</Text>
                  </View>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${sysInfo?.cpu_pct || 0}%`, backgroundColor: "#10B981" }]} />
                  </View>
                </View>

                {/* Agent processes */}
                <Text style={[styles.sidebarTitle, { marginTop: 14 }]}>Agent Processes</Text>
                <View style={styles.sidebarSectionAlt}>
                  {(sysInfo?.processes || []).slice(0, 4).map((proc, idx) => (
                    <View key={idx} style={styles.procRow}>
                      <Text style={styles.procCmd} numberOfLines={1}>{proc.cmd}</Text>
                      <Text style={styles.procStats}>{proc.pid} · {proc.cpu}% cpu</Text>
                    </View>
                  ))}
                  {(sysInfo?.processes || []).length === 0 && (
                    <Text style={styles.emptyText}>No running agent processes</Text>
                  )}
                </View>

                {/* Native Services launchd list */}
                <Text style={[styles.sidebarTitle, { marginTop: 14 }]}>Native Services</Text>
                <View style={styles.sidebarSection}>
                  {(sysInfo?.native_services || []).slice(0, 4).map((srv, idx) => (
                    <View key={idx} style={styles.procRow}>
                      <Text style={styles.srvName} numberOfLines={1}>{srv.name}</Text>
                      <Text style={[styles.srvStatus, { color: srv.status === "running" ? "#10B981" : "#FF716C" }]}>
                        {srv.status}
                      </Text>
                    </View>
                  ))}
                  {(sysInfo?.native_services || []).length === 0 && (
                    <Text style={styles.emptyText}>No active services found</Text>
                  )}
                </View>

                {/* CLI Tools Status */}
                <Text style={[styles.sidebarTitle, { marginTop: 14 }]}>CLI Tools</Text>
                <View style={styles.sidebarSectionAlt}>
                  {cliStatus.map((tool) => (
                    <View key={tool.id} style={styles.toolRow}>
                      <View style={[styles.toolDot, { backgroundColor: tool.installed ? "#10B981" : "#FF716C" }]} />
                      <Text style={styles.toolName}>{tool.name}</Text>
                    </View>
                  ))}
                </View>

                {/* Git Status / Workspaces */}
                <Text style={[styles.sidebarTitle, { marginTop: 14 }]}>Git Workspaces</Text>
                <View style={styles.sidebarSection}>
                  {gitProjects.map((proj, idx) => (
                    <View key={idx} style={styles.gitBox}>
                      <Text style={styles.gitBranch}>{proj.branch || "main"}</Text>
                      <Text style={styles.gitName} numberOfLines={1}>{proj.name}</Text>
                      <Text style={styles.gitPath} numberOfLines={1}>{proj.repo}</Text>
                    </View>
                  ))}
                  {gitProjects.length === 0 && (
                    <Text style={styles.emptyText}>No workspaces registered</Text>
                  )}
                </View>
              </ScrollView>
            )}

            {/* 2. MIDDLE AREA: Clock widget + Desks 3D Grid */}
            <View style={styles.mainGrid}>
              <View style={styles.dashboardWidgetRow}>
                {/* Active Indicator */}
                <View style={styles.sysActiveBadge}>
                  <View style={styles.pulseDot} />
                  <Text style={styles.sysActiveText}>SYS_ACTIVE: TRUE</Text>
                </View>

                {/* Futuristic Clock */}
                <View style={styles.clockWidget}>
                  <Text style={styles.clockLabel}>UTC TIME</Text>
                  <Text style={styles.clockTime}>{utcTime || "00:00:00"}</Text>
                  <Text style={styles.clockDate}>{utcDate || "—"}</Text>
                </View>
              </View>

              <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
                <DeskGrid />
              </ScrollView>
            </View>

            {/* 3. RIGHT COL: Dossier inline drawer (Visible on Desktop only) */}
            {isDesktop && selectedAgentId && (
              <View style={styles.rightDossierPanel}>
                <AgentDossier agentId={selectedAgentId} onClose={() => selectAgent(null)} />
              </View>
            )}
          </View>
        )}
      </View>

      {/* MOBILE SHEET: Fullscreen overlay sheet for agent dossier on Mobile devices */}
      {!isDesktop && selectedAgentId && (
        <Modal visible transparent animationType="slide" onRequestClose={() => selectAgent(null)}>
          <View style={styles.mobileModalContainer}>
            <View style={styles.mobileSheetHeader}>
              <AgentDossier agentId={selectedAgentId} onClose={() => selectAgent(null)} />
            </View>
          </View>
        </Modal>
      )}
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
    fontSize: 11,
    color: "#8899AA",
  },
  statusRight: {
    fontSize: 11,
    color: "#8899AA",
    fontFamily: "monospace",
  },
  workspace: {
    flex: 1,
  },
  layoutRow: {
    flexDirection: "row",
    flex: 1,
  },
  leftSidebar: {
    width: 250,
    backgroundColor: "#0C141E",
    borderRightWidth: 1,
    borderRightColor: "rgba(255, 255, 255, 0.05)",
    padding: 12,
  },
  sidebarTitle: {
    fontSize: 10,
    fontWeight: "700",
    color: "#81ECFF",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 8,
    fontFamily: "monospace",
  },
  sidebarSection: {
    backgroundColor: "#080F18",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.04)",
    padding: 8,
    gap: 6,
    marginBottom: 12,
  },
  sidebarSectionAlt: {
    backgroundColor: "#0C141E",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.04)",
    padding: 8,
    gap: 6,
    marginBottom: 12,
  },
  githubProfile: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  githubAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#080F18",
  },
  githubName: {
    fontSize: 11,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "monospace",
  },
  githubLogin: {
    fontSize: 9,
    color: "#8899AA",
    fontFamily: "monospace",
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
    fontSize: 9,
    fontWeight: "700",
    color: "#FF716C",
    fontFamily: "monospace",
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
    fontSize: 11,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "monospace",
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
    fontFamily: "monospace",
  },
  sidebarSub: {
    fontSize: 10,
    color: "#8899AA",
  },
  monitorRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  monitorKey: {
    fontSize: 10,
    color: "#8899AA",
    fontFamily: "monospace",
  },
  monitorValue: {
    fontSize: 10,
    fontWeight: "700",
    color: "#81ECFF",
    fontFamily: "monospace",
  },
  barTrack: {
    height: 4,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderRadius: 2,
    overflow: "hidden",
    marginTop: 3,
  },
  barFill: {
    height: "100%",
  },
  procRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 2,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.02)",
  },
  procCmd: {
    fontSize: 10,
    fontFamily: "monospace",
    color: "#C8D0DC",
    width: "60%",
  },
  procStats: {
    fontSize: 9,
    fontFamily: "monospace",
    color: "rgba(136, 153, 170, 0.6)",
  },
  srvName: {
    fontSize: 10,
    fontFamily: "monospace",
    color: "#C8D0DC",
    width: "65%",
  },
  srvStatus: {
    fontSize: 9,
    fontFamily: "monospace",
    fontWeight: "600",
  },
  toolRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 2,
  },
  toolDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  toolName: {
    fontSize: 10,
    color: "#C8D0DC",
    fontFamily: "monospace",
  },
  gitBox: {
    backgroundColor: "#0C141E",
    padding: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.04)",
    marginBottom: 4,
  },
  gitBranch: {
    fontSize: 10,
    color: "#81ECFF",
    fontFamily: "monospace",
    fontWeight: "700",
  },
  gitName: {
    fontSize: 11,
    color: "#E8EEFC",
    fontFamily: "monospace",
    fontWeight: "600",
    marginVertical: 2,
  },
  gitPath: {
    fontSize: 9,
    color: "rgba(136, 153, 170, 0.6)",
    fontFamily: "monospace",
  },
  mainGrid: {
    flex: 1,
    backgroundColor: "#080F18",
  },
  dashboardWidgetRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 4,
  },
  sysActiveBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(129, 236, 255, 0.04)",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.1)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#81ECFF",
  },
  sysActiveText: {
    fontSize: 10,
    color: "#81ECFF",
    fontWeight: "700",
    fontFamily: "monospace",
  },
  clockWidget: {
    backgroundColor: "#0C141E",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.05)",
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: "flex-end",
    gap: 2,
  },
  clockLabel: {
    fontSize: 8,
    color: "#8899AA",
    fontFamily: "monospace",
    fontWeight: "700",
  },
  clockTime: {
    fontSize: 16,
    fontWeight: "700",
    color: "#81ECFF",
    fontFamily: "monospace",
  },
  clockDate: {
    fontSize: 9,
    color: "rgba(136, 153, 170, 0.6)",
    fontFamily: "monospace",
  },
  rightDossierPanel: {
    width: 380,
    borderLeftWidth: 1,
    borderLeftColor: "rgba(255, 255, 255, 0.05)",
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
    fontFamily: "monospace",
  },
  emptyText: {
    fontSize: 10,
    color: "rgba(136, 153, 170, 0.5)",
    fontFamily: "monospace",
    textAlign: "center",
    paddingVertical: 4,
  },
  mobileModalContainer: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  mobileSheetHeader: {
    backgroundColor: "#0F1A2E",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    height: "90%",
    overflow: "hidden",
  },
});
