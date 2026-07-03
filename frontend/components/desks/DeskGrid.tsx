import { View, Text, StyleSheet, Pressable, Image, ActivityIndicator } from "react-native";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import type { Agent, AgentState } from "@/types";

export default function DeskGrid() {
  const agents = useAgentStore((s) => s.agents);
  const agentStates = useAgentStore((s) => s.agentStates);
  const selectedAgentId = useUiStore((s) => s.selectedAgentId);
  const selectAgent = useUiStore((s) => s.selectAgent);

  const getAgentColor = (agent: Agent) => {
    return agent.color || "#81ECFF";
  };

  return (
    <View style={styles.grid}>
      {agents.map((agent) => {
        const state = agentStates.get(agent.id);
        const isActive = state?.active || false;
        const status = (state?.status || "Offline").toUpperCase();
        const color = getAgentColor(agent);
        const isSelected = selectedAgentId === agent.id;

        const screenLines = isActive
          ? [`▶ ${agent.id}`, `▸ WORKING`, state?.task_id || "SYS_OK"]
          : [`■ ${agent.id}`, `  STANDBY`, "-------"];

        const avatarUrl = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${encodeURIComponent(
          agent.id
        )}&backgroundColor=0a1520&radius=4&size=48`;

        return (
          <Pressable
            key={agent.id}
            style={[
              styles.deskCard,
              isSelected && styles.deskCardSelected,
              { borderColor: isSelected ? color : "rgba(255, 255, 255, 0.05)" },
            ]}
            onPress={() => selectAgent(agent.id)}
          >
            {/* Workstation Avatar & Status Dot */}
            <View style={styles.avatarContainer}>
              <View style={[styles.avatarGlow, isActive && { backgroundColor: `${color}25`, shadowColor: color }]}>
                <Image source={{ uri: avatarUrl }} style={styles.avatarImg} />
              </View>
              <View style={styles.idRow}>
                <Text style={[styles.agentIdText, { color }]}>{agent.id}</Text>
                <View style={[styles.statusDot, { backgroundColor: isActive ? "#10B981" : "#FF716C" }]} />
              </View>
              <Text style={styles.roleText} numberOfLines={1}>
                {agent.role || "Agent"}
              </Text>
            </View>

            {/* Monitor Workstation */}
            <View style={styles.monitorWrap}>
              <View
                style={[
                  styles.monitorScreen,
                  isActive
                    ? { borderColor: `${color}80`, backgroundColor: "rgba(0, 0, 0, 0.6)" }
                    : { borderColor: "rgba(255, 255, 255, 0.1)", backgroundColor: "rgba(0, 0, 0, 0.3)" },
                ]}
              >
                {screenLines.map((line, idx) => (
                  <Text
                    key={idx}
                    style={[
                      styles.screenText,
                      isActive ? { color } : { color: "rgba(136, 153, 170, 0.4)" },
                    ]}
                    numberOfLines={1}
                  >
                    {line}
                  </Text>
                ))}
              </View>
              <View style={styles.monitorStand} />
              <View style={styles.monitorBase} />
            </View>

            {/* Bottom Status Row */}
            <View style={styles.statusRow}>
              <Text style={styles.statusText}>{status}</Text>
              <Text style={styles.tasksCount}>
                {(state?.history || []).length} done
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 16,
    padding: 16,
    justifyContent: "center",
  },
  deskCard: {
    width: 200,
    backgroundColor: "#0C141E",
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    alignItems: "center",
    gap: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 5,
  },
  deskCardSelected: {
    borderWidth: 2,
    shadowOpacity: 0.5,
  },
  avatarContainer: {
    alignItems: "center",
    gap: 6,
    width: "100%",
  },
  avatarGlow: {
    padding: 4,
    borderRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 10,
  },
  avatarImg: {
    width: 48,
    height: 48,
    borderRadius: 6,
    backgroundColor: "#0A1520",
  },
  idRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 2,
  },
  agentIdText: {
    fontSize: 13,
    fontWeight: "700",
    fontFamily: "monospace",
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  roleText: {
    fontSize: 11,
    color: "#8899AA",
  },
  monitorWrap: {
    alignItems: "center",
    width: "100%",
  },
  monitorScreen: {
    width: "100%",
    height: 64,
    borderRadius: 8,
    borderWidth: 1.5,
    paddingHorizontal: 8,
    paddingVertical: 6,
    justifyContent: "center",
  },
  screenText: {
    fontSize: 10,
    fontFamily: "monospace",
    lineHeight: 15,
  },
  monitorStand: {
    width: 8,
    height: 10,
    backgroundColor: "rgba(255, 255, 255, 0.15)",
  },
  monitorBase: {
    width: 32,
    height: 3,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
  statusRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    width: "100%",
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.04)",
    paddingTop: 8,
    marginTop: 2,
  },
  statusText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#8899AA",
    fontFamily: "monospace",
  },
  tasksCount: {
    fontSize: 9,
    color: "rgba(136, 153, 170, 0.6)",
    fontFamily: "monospace",
  },
});
