import { useCallback, useState } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import { ModalType } from "@/types";

export default function DeskGrid() {
  const agents = useAgentStore((s) => s.agents);
  const agentStates = useAgentStore((s) => s.agentStates);
  const openModal = useUiStore((s) => s.openModal);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const hexToRgb = (hex: string) => {
    if (!hex || hex.length < 7) return "8,180,220";
    const r = Number.parseInt(hex.slice(1, 3), 16);
    const g = Number.parseInt(hex.slice(3, 5), 16);
    const b = Number.parseInt(hex.slice(5, 7), 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? "8,180,220" : `${r},${g},${b}`;
  };

  const handlePointerEnter = useCallback((id: string) => setHoveredId(id), []);
  const handlePointerLeave = useCallback(() => setHoveredId(null), []);

  return (
    <View className="desk-container" style={styles.grid} testID="desk-grid-root">
      {agents.map((agent, idx) => {
        const state = agentStates.get(agent.id);
        const isActive = state?.active || false;
        const color = agent.color || Color.accent;
        const rgb = hexToRgb(color);
        const status = (state?.status || t("deskGrid.offlineFallback")).toUpperCase();
        const showTooltip = hoveredId === agent.id;

        const screenLines = isActive
          ? [`▶ ${agent.id}`, t("deskGrid.working"), state?.task_id || t("deskGrid.sysOk")]
          : [`■ ${agent.id}`, t("deskGrid.standby"), t("deskGrid.separator")];

        const avatarUrl = `https://api.dicebear.com/9.x/bottts-neutral/png?seed=${encodeURIComponent(
          agent.id,
        )}&backgroundColor=0a1520&radius=4&size=48`;

        const animationDelay = `${idx * -1.7}s`;

        return (
          <Pressable
            key={agent.id}
            className="desk-3d"
            style={({ hovered }) =>
              [
                styles.deskCard,
                hovered && ({ zIndex: 100 } as const),
                { animationDelay } as { animationDelay: string },
              ] as StyleProp<ViewStyle>
            }
            onPress={() => openModal(ModalType.AgentDossier, { id: agent.id })}
            onPointerEnter={Platform.OS === "web" ? () => handlePointerEnter(agent.id) : undefined}
            onPointerLeave={Platform.OS === "web" ? handlePointerLeave : undefined}
            onPressIn={Platform.OS !== "web" ? () => handlePointerEnter(agent.id) : undefined}
            onPressOut={Platform.OS !== "web" ? handlePointerLeave : undefined}
            testID={`desk-grid-agent-card-${agent.id}`}
          >
            {/* Hover Tooltip */}
            {showTooltip && (
              <View style={styles.tooltip}>
                <Text style={styles.tooltipTag}>
                  {isActive ? t("deskGrid.activeNode") : t("deskGrid.standbyNode")} · {t("deskGrid.desk", { number: idx + 1 })}
                </Text>
                <Text style={styles.tooltipTask} numberOfLines={3}>
                  {state?.task || t("deskGrid.awaitingDirectives")}
                </Text>
                {state?.task_id ? <Text style={styles.tooltipId}>{t("deskGrid.promptPrefix")}{state.task_id}</Text> : null}
                <View style={styles.tooltipStatusRow}>
                  <View
                    style={[
                      styles.tooltipDot,
                      {
                        backgroundColor: isActive ? color : "#444",
                        ...(isActive && Platform.OS === "web" ? { boxShadow: `0px 0px 6px ${color}` } : {}),
                      },
                    ]}
                  />
                  <Text style={[styles.tooltipStatusText, { color: isActive ? color : Color.textSecondary }]}>
                    {status}
                  </Text>
                  <Text style={styles.tooltipDone}>{t("deskGrid.done", { count: (state?.history || []).length })}</Text>
                </View>
                <View style={styles.tooltipArrow} />
              </View>
            )}

            {/* Agent Avatar */}
            <View
              className="ws-agent-avatar"
              style={[
                styles.avatarContainer,
                isActive && {
                  backgroundColor: "rgba(0,0,0,0.25)",
                  borderColor: color,
                  boxShadow: `0px 0px 22px ${color}54`,
                },
              ]}
            >
              <Image source={{ uri: avatarUrl }} style={styles.avatarImg} resizeMode="contain" />
              <Text style={[styles.agentIdText, { color: isActive ? color : Color.textSecondary }]} numberOfLines={1}>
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
                      ...(isActive
                        ? {
                            boxShadow: `0px 0px 18px rgba(${rgb}, 0.25)`,
                          }
                        : {}),
                    },
                  ]}
                >
                  {screenLines.map((line, lIdx) => (
                    <Text
                      key={`${agent.id}-${lIdx}`}
                      style={[styles.screenText, { color: `rgba(${rgb}, ${isActive ? 0.9 : 0.3})` }]}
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
                  {
                    borderColor: `rgba(${rgb}, 0.2)`,
                    ...(isActive
                      ? {
                          boxShadow: `0px 4px 15px rgba(${rgb}, 0.06)`,
                        }
                      : {}),
                  },
                ]}
              >
                <View className="ws-keyboard" style={styles.keyboard} />
                <View className="ws-mug" style={styles.mug} />
              </View>
              <View className="ws-desk-ledge" style={styles.deskLedge} />
            </View>

            {/* Stats row */}
            <View style={styles.statusRow}>
              <Text style={[styles.statusText, { color: isActive ? color : Color.textSecondary }]}>{status}</Text>
              <Text style={styles.tasksCount}>{t("deskGrid.done", { count: (state?.history || []).length })}</Text>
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
    gap: 32,
    paddingTop: 120,
    paddingHorizontal: 24,
    paddingBottom: 4,
    justifyContent: "center",
    overflow: "visible",
    transform: [{ perspective: 900 }],
  },
  deskCard: {
    width: 140,
    alignItems: "center",
    position: "relative",
    zIndex: 5,
    overflow: "visible",
  },
  deskCardSelected: {
    backgroundColor: "rgba(129, 236, 255, 0.03)",
  },
  tooltip: {
    position: "absolute",
    bottom: "105%",
    left: "50%",
    transform: [{ translateX: -105 }],
    width: 210,
    backgroundColor: "rgba(8, 15, 24, 0.95)",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.3)",
    borderRadius: 6,
    padding: 12,
    zIndex: 999,
    backdropFilter: "blur(14px)",
    boxShadow: "0px 0px 25px rgba(129, 236, 255, 0.12), 0px 8px 24px rgba(0, 0, 0, 0.5)",
  },
  tooltipTag: {
    fontSize: font.xs,
    color: "rgba(129, 236, 255, 0.5)",
    fontWeight: "700",
    fontFamily: FontFamily.mono,
    letterSpacing: 1.5,
    marginBottom: 6,
    textTransform: "uppercase",
  },
  tooltipTask: {
    fontSize: font.sm,
    color: Color.text,
    lineHeight: 15,
    marginBottom: 6,
    fontWeight: "500",
  },
  tooltipId: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    color: Color.accent,
    marginBottom: 6,
  },
  tooltipStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  tooltipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  tooltipStatusText: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    letterSpacing: 1,
  },
  tooltipDone: {
    fontSize: font.xs,
    color: Color.textMuted,
    marginLeft: "auto",
    fontFamily: FontFamily.mono,
  },
  tooltipArrow: {
    position: "absolute",
    bottom: -6,
    left: "50%",
    marginLeft: -6,
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 6,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: "rgba(129, 236, 255, 0.25)",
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
  },
  agentIdText: {
    fontSize: font.sm,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
    marginTop: 4,
  },
  workstation: {
    width: 140,
    alignItems: "center",
    transform: [{ perspective: 900 }, { rotateX: "8deg" }],
    overflow: "visible",
  },
  monitorWrap: {
    width: "100%",
    alignItems: "center",
    overflow: "visible",
  },
  monitorScreen: {
    width: 90,
    height: 60,
    borderRadius: 4,
    borderWidth: 2,
    padding: 4,
    justifyContent: "center",
  },
  screenText: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    textAlign: "center",
    lineHeight: 11,
  },
  monitorStand: {
    width: 4,
    height: 18,
    backgroundColor: "rgba(129, 236, 255, 0.15)",
  },
  monitorBase: {
    width: 28,
    height: 4,
    backgroundColor: "rgba(129, 236, 255, 0.15)",
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
  },
  deskSurface: {
    width: 140,
    height: 26,
    borderWidth: 1,
    borderTopWidth: 0,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    alignItems: "center",
    marginTop: 1,
    backgroundColor: "#0c1e2c",
  },
  keyboard: {
    width: 50,
    height: 8,
    backgroundColor: "rgba(129, 236, 255, 0.07)",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.12)",
    borderRadius: 1,
  },
  mug: {
    width: 10,
    height: 13,
    backgroundColor: "rgba(255, 215, 9, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(255, 215, 9, 0.25)",
    boxShadow: "0px 0px 6px rgba(255, 215, 9, 0.15)",
  },
  deskLedge: {
    width: 140,
    height: 12,
    backgroundColor: "#070e18",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.07)",
    borderTopWidth: 0,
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
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    fontWeight: "700",
  },
  tasksCount: {
    fontSize: font.xs,
    color: "rgba(136, 153, 170, 0.6)",
    fontFamily: FontFamily.mono,
  },
});
