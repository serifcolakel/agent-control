import { View, Text, StyleSheet, Pressable, Image } from "react-native";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";

export default function DeskGrid() {
  const agents = useAgentStore((s) => s.agents);
  const agentStates = useAgentStore((s) => s.agentStates);
  const selectedAgentId = useUiStore((s) => s.selectedAgentId);
  const selectAgent = useUiStore((s) => s.selectAgent);

  const hexToRgb = (hex: string) => {
    if (!hex || hex.length < 7) return "8,180,220";
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return isNaN(r) || isNaN(g) || isNaN(b) ? "8,180,220" : `${r},${g},${b}`;
  };

  return (
    <View className="desk-container" style={styles.grid}>
      {agents.map((agent, idx) => {
        const state = agentStates.get(agent.id);
        const isActive = state?.active || false;
        const color = agent.color || "#81ECFF";
        const rgb = hexToRgb(color);
        const isSelected = selectedAgentId === agent.id;
        const status = (state?.status || "Offline").toUpperCase();

        const screenLines = isActive
          ? [`▶ ${agent.id}`, `▸ WORKING`, state?.task_id || "SYS_OK"]
          : [`■ ${agent.id}`, `  STANDBY`, "-------"];

        const avatarUrl = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${encodeURIComponent(
          agent.id
        )}&backgroundColor=0a1520&radius=4&size=48`;

        const animationDelay = `${idx * -1.7}s`;

        return (
          <Pressable
            key={agent.id}
            className={`desk-3d ${isSelected ? "selected" : ""}`}
            style={[
              styles.deskCard,
              isSelected && styles.deskCardSelected,
              { animationDelay } as any,
            ]}
            onPress={() => selectAgent(agent.id)}
          >
            {/* Hover Tooltip */}
            <View className="desk-tooltip" style={styles.tooltip}>
              <Text className="tooltip-tag" style={styles.tooltipTag}>
                {isActive ? "■ ACTIVE NODE" : "□ STANDBY"} · DESK {idx + 1}
              </Text>
              <Text style={styles.tooltipTask} numberOfLines={3}>
                {state?.task || "Awaiting directives..."}
              </Text>
              {state?.task_id ? (
                <Text style={styles.tooltipId}>&gt;_ {state.task_id}</Text>
              ) : null}
              <View style={styles.tooltipStatusRow}>
                <View
                  style={[
                    styles.tooltipDot,
                    {
                      backgroundColor: isActive ? color : "#444",
                    },
                  ]}
                />
                <Text style={[styles.tooltipStatusText, { color: isActive ? color : "#8899AA" }]}>
                  {status}
                </Text>
                <Text style={styles.tooltipDone}>
                  {(state?.history || []).length} done
                </Text>
              </View>
            </View>

            {/* Agent Avatar */}
            <View
              className="ws-agent-avatar"
              style={[
                styles.avatarContainer,
                isActive && {
                  backgroundColor: "rgba(0,0,0,0.25)",
                  borderColor: color,
                },
              ]}
            >
              <Image source={{ uri: avatarUrl }} style={styles.avatarImg} />
              <Text style={[styles.agentIdText, { color: isActive ? color : "#8899AA" }]} numberOfLines={1}>
                {agent.id}
              </Text>
            </View>

            {/* Workstation Computer Monitor */}
            <View className="workstation" style={styles.workstation}>
              <View className="ws-monitor-wrap" style={styles.monitorWrap}>
                <View
                  className="ws-monitor"
                  style={[
                    styles.monitorScreen,
                    {
                      borderColor: `rgba(${rgb}, ${isActive ? 0.5 : 0.15})`,
                      backgroundColor: isActive ? "rgba(0, 0, 0, 0.6)" : "rgba(0, 0, 0, 0.3)",
                    },
                  ]}
                >
                  {screenLines.map((line, lIdx) => (
                    <Text
                      key={lIdx}
                      style={[
                        styles.screenText,
                        { color: `rgba(${rgb}, ${isActive ? 0.9 : 0.3})` },
                      ]}
                      numberOfLines={1}
                    >
                      {line}
                    </Text>
                  ))}
                </View>
              </View>
              <View className="ws-monitor-stand" style={styles.monitorStand} />
              <View className="ws-monitor-base" style={styles.monitorBase} />

              {/* Keyboard and Mug Details */}
              <View
                className="ws-desk-surface"
                style={[
                  styles.deskSurface,
                  { borderColor: `rgba(${rgb}, 0.2)` },
                ]}
              >
                <View className="ws-keyboard" style={styles.keyboard} />
                <View className="ws-mug" style={styles.mug} />
              </View>
              <View className="ws-desk-ledge" style={styles.deskLedge} />
            </View>

            {/* Stats row */}
            <View style={styles.statusRow}>
              <Text style={[styles.statusText, { color: isActive ? color : "#8899AA" }]}>{status}</Text>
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
    gap: 20,
    padding: 24,
    justifyContent: "center",
  },
  deskCard: {
    width: 170,
    backgroundColor: "#0C141E",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.05)",
    padding: 12,
    alignItems: "center",
    position: "relative",
  },
  deskCardSelected: {
    backgroundColor: "rgba(129, 236, 255, 0.03)",
  },
  tooltip: {
    position: "absolute",
    bottom: "105%",
    left: "50%",
    transform: [{ translateX: -85 }],
    width: 170,
    backgroundColor: "rgba(8, 15, 24, 0.95)",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.3)",
    borderRadius: 6,
    padding: 8,
    zIndex: 99,
    display: "none", // Will be shown on hover in web via CSS class `.desk-tooltip`
  },
  tooltipTag: {
    fontSize: 8,
    color: "#81ECFF",
    fontWeight: "700",
    fontFamily: "monospace",
    marginBottom: 4,
  },
  tooltipTask: {
    fontSize: 10,
    color: "#E8EEFC",
    lineHeight: 14,
    marginBottom: 4,
  },
  tooltipId: {
    fontSize: 9,
    fontFamily: "monospace",
    color: "#81ECFF",
    marginBottom: 4,
  },
  tooltipStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  tooltipDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  tooltipStatusText: {
    fontSize: 9,
    fontFamily: "monospace",
  },
  tooltipDone: {
    fontSize: 8,
    color: "#8899AA",
    marginLeft: "auto",
  },
  avatarContainer: {
    width: "100%",
    alignItems: "center",
    padding: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "transparent",
    marginBottom: 8,
  },
  avatarImg: {
    width: 48,
    height: 48,
    resizeMode: "contain",
  },
  agentIdText: {
    fontSize: 12,
    fontWeight: "700",
    fontFamily: "monospace",
    marginTop: 4,
  },
  workstation: {
    width: 110,
    alignItems: "center",
  },
  monitorWrap: {
    width: "100%",
    alignItems: "center",
  },
  monitorScreen: {
    width: 80,
    height: 50,
    borderRadius: 4,
    borderWidth: 1.5,
    padding: 4,
    justifyContent: "center",
  },
  screenText: {
    fontSize: 8,
    fontFamily: "monospace",
    textAlign: "center",
    lineHeight: 11,
  },
  monitorStand: {
    width: 4,
    height: 10,
    backgroundColor: "rgba(129, 236, 255, 0.15)",
  },
  monitorBase: {
    width: 24,
    height: 3,
    backgroundColor: "rgba(129, 236, 255, 0.15)",
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
  },
  deskSurface: {
    width: 100,
    height: 6,
    borderWidth: 1,
    borderTopWidth: 0,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    alignItems: "center",
    marginTop: 1,
  },
  keyboard: {
    width: 32,
    height: 2,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    borderRadius: 1,
  },
  mug: {
    width: 4,
    height: 4,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    borderRadius: 2,
  },
  deskLedge: {
    width: 106,
    height: 2,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    marginTop: 1,
  },
  statusRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    width: "100%",
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.02)",
    paddingTop: 8,
  },
  statusText: {
    fontSize: 9,
    fontFamily: "monospace",
    fontWeight: "700",
  },
  tasksCount: {
    fontSize: 9,
    color: "rgba(136, 153, 170, 0.6)",
    fontFamily: "monospace",
  },
});
