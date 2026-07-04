import React, { useState } from "react";
import {
  ScrollView,
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  ActivityIndicator,
} from "react-native";
import {
  useSysInfoQuery,
  useCliInstallStatusQuery,
  useGitProjectsQuery,
} from "@/hooks/useQueries";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import { installCliTool } from "@/services/api";
import {
  GlobeIcon,
  ChartBarsIcon,
  CodeBracketsIcon,
  LightningIcon,
  DocumentIcon,
  RefreshIcon,
  ClockIcon,
  GitBranchIcon,
} from "@/components/icons/Icons";

interface LeftPanelModalProps {
  onClose: () => void;
}

export default function LeftPanelModal({ onClose }: LeftPanelModalProps) {
  const { data: sysInfo, refetch: refetchSysInfo } = useSysInfoQuery();
  const { data: cliStatus = [], refetch: refetchCli } = useCliInstallStatusQuery();
  const { data: gitProjects = [] } = useGitProjectsQuery();

  const agents = useAgentStore((s: any) => s.agents);
  const agentStates = useAgentStore((s: any) => s.agentStates);
  const openModal = useUiStore((s: any) => s.openModal);

  const [installingToolId, setInstallingToolId] = useState<string | null>(null);

  const handleInstallCli = async (toolId: string) => {
    setInstallingToolId(toolId);
    try {
      await installCliTool({ tool_id: toolId });
      await Promise.all([refetchSysInfo(), refetchCli()]);
    } catch {
      // silent
    } finally {
      setInstallingToolId(null);
    }
  };

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      {/* System Monitor */}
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
            <View
              style={[
                styles.barFill,
                {
                  width: `${sysInfo?.ram_pct || 0}%`,
                  backgroundColor: "rgba(129, 236, 255, 0.5)",
                },
              ]}
            />
          </View>

          <View style={[styles.monitorRow, { marginTop: 8 }]}>
            <Text style={styles.monitorKey}>CPU</Text>
            <Text style={[styles.monitorValue, { color: "#10B981" }]}>
              {(Number(sysInfo?.cpu_pct) || 0).toFixed(1)}%
            </Text>
          </View>
          <View style={styles.barTrack}>
            <View
              style={[
                styles.barFill,
                {
                  width: ((Number(sysInfo?.cpu_pct) || 0).toFixed(1) + "%") as any,
                  backgroundColor: "#10B981",
                },
              ]}
            />
          </View>
        </View>
      </View>

      {/* Agent Processes */}
      <View style={styles.sidebarSectionAlt}>
        <View style={styles.sectionLabel}>
          <CodeBracketsIcon size={12} />
          <Text style={styles.sectionLabelTitle}>Agent Processes</Text>
          <View
            style={[
              styles.ocIndicator,
              {
                backgroundColor: sysInfo?.opencode_active ? "#10B981" : "#6F7682",
              },
            ]}
          />
        </View>
        <View style={{ marginTop: 8 }}>
          {(sysInfo?.processes || []).slice(0, 4).map((proc, idx) => {
            const cmdLower = (proc.cmd || "").toLowerCase();
            const isOC = cmdLower.includes("opencode") || cmdLower.includes("codex");
            const isSupv =
              cmdLower.includes("supervisor") ||
              cmdLower.includes("office.py") ||
              cmdLower.includes("main.py");
            const icon = isOC ? "🤖" : isSupv ? "🔧" : "⚙️";
            const bClass = proc.cpu > 5 ? "active" : "idle";
            const bLabel = proc.cpu > 5 ? "ACTIVE" : "IDLE";

            return (
              <View key={idx} style={styles.procItem}>
                <Text style={styles.procIcon}>{icon}</Text>
                <View style={styles.procInfo}>
                  <Text style={styles.procName} numberOfLines={1}>
                    {proc.cmd}
                  </Text>
                  <Text style={styles.procCpu}>
                    PID:{proc.pid} · CPU:{(Number(proc.cpu) || 0).toFixed(1)}% · MEM:
                    {(Number(proc.mem) || 0).toFixed(1)}%
                  </Text>
                </View>
                <Text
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
            <Text style={styles.emptyText}>No running processes found</Text>
          )}
        </View>
      </View>

      {/* Native Services */}
      <View style={styles.sidebarSection}>
        <View style={styles.sectionLabel}>
          <LightningIcon size={12} />
          <Text style={styles.sectionLabelTitle}>Native Services</Text>
        </View>
        <View style={{ marginTop: 8 }}>
          {(sysInfo?.native_services || []).slice(0, 4).map((srv, idx) => {
            const isActive = srv.pid !== "-";
            return (
              <View key={idx} style={styles.procItem}>
                <Text
                  style={[
                    styles.procBadge,
                    isActive ? styles.procBadgeActive : styles.procBadgeIdle,
                  ]}
                >
                  {isActive ? "RUNNING" : "STOPPED"}
                </Text>
                <View style={styles.procInfo}>
                  <Text style={styles.procName} numberOfLines={1}>
                    {srv.name}
                  </Text>
                  <Text style={styles.procCpu}>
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

      {/* CLI Tools */}
      <View style={styles.sidebarSectionAlt}>
        <View style={styles.sectionLabel}>
          <DocumentIcon size={12} />
          <Text style={styles.sectionLabelTitle}>CLI Tools</Text>
          <Pressable onPress={() => { refetchSysInfo(); refetchCli(); }} style={styles.sectionReloadBtn}>
            <RefreshIcon size={10} />
          </Pressable>
        </View>
        <View style={{ marginTop: 8 }}>
          {cliStatus.map((tool) => {
            const isInstalling = installingToolId === tool.id;
            return (
              <View key={tool.id} style={styles.cliStatusRow}>
                <Text style={styles.cliName}>{tool.name || tool.id}</Text>
                {tool.installed ? (
                  <Text style={styles.cliBadgeInstalled}>✓</Text>
                ) : (
                  <Pressable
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
          {agents.map((a: any) => {
            const state = agentStates.get(a.id);
            const isActive = state?.active || false;
            return (
              <Pressable
                key={a.id}
                style={[styles.sessionItem, isActive && styles.sessionItemActive]}
                onPress={() => {
                  onClose();
                  openModal("agent-dossier", { id: a.id });
                }}
              >
                <Text style={styles.sessionName} numberOfLines={1}>
                  {a.id}
                </Text>
                <Text style={styles.sessionId} numberOfLines={1}>
                  {state?.task_id || a.id.slice(0, 12) + "..."}
                </Text>
                <View style={styles.sessionMeta}>
                  <Text style={styles.sessionMetaText}>
                    {(state?.history || []).length} events
                  </Text>
                  <Text
                    style={[
                      styles.sessionMetaText,
                      { color: isActive ? "#10B981" : "#8899AA" },
                    ]}
                  >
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
              <Text style={styles.gitName} numberOfLines={1}>
                {proj.name}
              </Text>
              <View style={styles.gitStatRow}>
                <Text style={styles.gitStat}>CHANGED</Text>
                <Text style={[styles.gitStat, { color: "#10B981" }]}>synced</Text>
              </View>
              <Text style={styles.gitPath} numberOfLines={1}>
                {proj.repo}
              </Text>
            </View>
          ))}
          {gitProjects.length === 0 && (
            <Text style={styles.emptyText}>No workspaces registered</Text>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0C141E",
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
  sectionLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  sectionLabelTitle: {
    fontSize: 10,
    fontWeight: "700",
    color: "#81ECFF",
    textTransform: "uppercase",
    letterSpacing: 1.8,
    fontFamily: "Space Grotesk",
  },
  sectionLabelBadge: {
    marginLeft: "auto",
    fontSize: 9,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
    backgroundColor: "rgba(129, 236, 255, 0.1)",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 3,
  },
  sectionReloadBtn: {
    marginLeft: "auto",
    padding: 2,
  },
  ocIndicator: {
    marginLeft: "auto",
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  monitorRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  monitorKey: {
    fontSize: 10,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
  },
  monitorValue: {
    fontSize: 10,
    fontWeight: "700",
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
  },
  barTrack: {
    height: 3,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderRadius: 1.5,
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
  },
  procItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.03)",
  },
  procIcon: {
    fontSize: 12,
  },
  procInfo: {
    flex: 1,
    minWidth: 0,
  },
  procName: {
    fontSize: 10,
    color: "#E8EEFC",
    fontFamily: "JetBrains Mono",
  },
  procCpu: {
    fontSize: 8,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
    marginTop: 2,
  },
  procBadge: {
    fontSize: 8,
    fontWeight: "700",
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 2,
    fontFamily: "Space Grotesk",
  },
  procBadgeActive: {
    color: "#10B981",
    backgroundColor: "rgba(16, 185, 129, 0.1)",
  },
  procBadgeIdle: {
    color: "#8899AA",
    backgroundColor: "rgba(255, 255, 255, 0.05)",
  },
  cliStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.03)",
  },
  cliName: {
    fontSize: 10,
    color: "#E8EEFC",
    fontFamily: "JetBrains Mono",
  },
  cliBadgeInstalled: {
    fontSize: 10,
    color: "#10B981",
    fontWeight: "700",
  },
  cliInstallBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
    backgroundColor: "transparent",
    borderRadius: 2,
  },
  cliInstallBtnText: {
    fontSize: 8,
    fontWeight: "700",
    color: "#81ECFF",
    fontFamily: "Space Grotesk",
  },
  sessionItem: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 4,
  },
  sessionItemActive: {
    backgroundColor: "rgba(129, 236, 255, 0.06)",
    borderLeftWidth: 2,
    borderLeftColor: "#81ECFF",
    paddingLeft: 10,
  },
  sessionName: {
    fontSize: 11,
    fontWeight: "600",
    color: "#E8EEFC",
    fontFamily: "Inter",
  },
  sessionId: {
    fontSize: 9,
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
    fontSize: 8,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
  },
  gitBox: {
    backgroundColor: "rgba(0, 0, 0, 0.15)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.04)",
    borderRadius: 4,
    padding: 8,
    marginBottom: 6,
  },
  gitBranch: {
    fontSize: 10,
    fontWeight: "700",
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
  },
  gitName: {
    fontSize: 9,
    color: "#E8EEFC",
    fontFamily: "Inter",
    marginTop: 2,
  },
  gitStatRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 6,
  },
  gitStat: {
    fontSize: 8,
    fontWeight: "700",
    color: "#ECC94B",
    fontFamily: "Space Grotesk",
  },
  gitPath: {
    fontSize: 8,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
    marginTop: 4,
  },
  emptyText: {
    fontSize: 10,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
    textAlign: "center",
    paddingVertical: 12,
  },
});
