import React from "react";
import {
  ScrollView,
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
} from "react-native";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import { ModalType } from "@/types";
import { Color, FontFamily, Spacing } from "@/constants/theme";
import { font } from "@/constants/typography";
import {
  LightningIcon,
  GlobeIcon,
  DocumentIcon,
  LockIcon,
} from "@/components/icons/Icons";

interface RightPanelModalProps {
  onClose: () => void;
}

export default function RightPanelModal({ onClose }: RightPanelModalProps) {
  const agents = useAgentStore((s) => s.agents);
  const agentStates = useAgentStore((s) => s.agentStates);
  const openModal = useUiStore((s) => s.openModal);

  const activeCount = Array.from(agentStates.values()).filter((st) => st.active).length;

  return (
    <View style={styles.container}>
      <View style={styles.rightSidebarHeader}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <LightningIcon size={12} />
          <Text style={styles.rightSidebarTitle}>Agent State</Text>
        </View>
        <Text style={styles.rightSidebarActiveCount}>
          <Text style={{ color: Color.accent }}>{activeCount}</Text> active
        </Text>
      </View>
      <ScrollView style={styles.rightSidebarList} showsVerticalScrollIndicator={false}>
        {agents.map((a, idx) => {
          const state = agentStates.get(a.id);
          const isActive = state?.active || false;
          const status = (state?.status || "Offline").toLowerCase();
          const color = a.color || Color.accent;

          let statusLabel = "STANDBY";
          let badgeColor: string = Color.warning; // yellow
          if (!isActive) {
            statusLabel = "OFFLINE";
            badgeColor = Color.error;
          } else if (status === "working") {
            statusLabel = "WORKING";
            badgeColor = Color.success;
          } else if (status === "blocked") {
            statusLabel = "BLOCKED";
            badgeColor = Color.error;
          }

          const avatarUrl = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${encodeURIComponent(
            a.id
          )}&backgroundColor=0a1520&radius=4&size=48`;

          return (
            <Pressable
              key={a.id}
              style={styles.agentCard}
              onPress={() => {
                onClose();
                openModal(ModalType.AgentDossier, { id: a.id });
              }}
            >
              <View style={styles.deskBadge}>
                <Text style={styles.deskBadgeText}>D{idx + 1}</Text>
              </View>
              <View style={styles.cardInner}>
                <View style={styles.cardTop}>
                  <Image source={{ uri: avatarUrl }} style={styles.cardAvatar} />
                  <View style={styles.cardInfo}>
                    <Text style={styles.cardName}>{a.id}</Text>
                    <Text style={styles.cardRole} numberOfLines={1}>
                      {a.role || "Agent"}
                    </Text>
                    <View
                      style={[
                        styles.cardBadges,
                        {
                          backgroundColor: badgeColor + "15",
                          borderColor: badgeColor,
                        },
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
                    <GlobeIcon size={8} color={isActive ? Color.success : Color.textMuted} />
                    <Text style={[styles.iconStat, isActive && { color: Color.success }]}>
                      {isActive ? "ACTIVE" : "OFFLINE"}
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <DocumentIcon
                      size={8}
                      color={(state?.history || []).length > 0 ? Color.success : Color.textMuted}
                    />
                    <Text
                      style={[
                        styles.iconStat,
                        (state?.history || []).length > 0 && { color: Color.success },
                      ]}
                    >
                      {(state?.history || []).length} done
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <LockIcon size={8} color={isActive ? Color.warningAlt : Color.textMuted} />
                    <Text style={[styles.iconStat, isActive && { color: Color.warningAlt }]}>
                      {isActive ? "LOCK_OK" : "UNSECURED"}
                    </Text>
                  </View>
                </View>
                <View style={styles.cardMetaRow}>
                  <Text style={styles.cardMetaText}>
                    ROOM: {(state?.room || "WORKSPACE").toUpperCase()}
                  </Text>
                  <Text style={styles.cardMetaText}>
                    CMD: {(state?.status || "OFFLINE").toUpperCase()}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Color.card,
  },
  rightSidebarHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
  },
  rightSidebarTitle: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.accent,
    textTransform: "uppercase",
    letterSpacing: 1.8,
    fontFamily: FontFamily.display,
  },
  rightSidebarActiveCount: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    letterSpacing: 0.5,
  },
  rightSidebarList: {
    flex: 1,
    padding: 12,
  },
  agentCard: {
    backgroundColor: Color.bg,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.05)",
    borderRadius: 6,
    marginBottom: 10,
    position: "relative",
    overflow: "hidden",
  },
  deskBadge: {
    position: "absolute",
    top: 0,
    left: 0,
    backgroundColor: "rgba(129, 236, 255, 0.08)",
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
    borderBottomRightRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    zIndex: 2,
  },
  deskBadgeText: {
    fontSize: font.xs,
    color: Color.accent,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
  },
  cardInner: {
    padding: 10,
    paddingTop: 16,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  cardAvatar: {
    width: 32,
    height: 32,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  cardInfo: {
    flex: 1,
    minWidth: 0,
  },
  cardName: {
    fontSize: font.mini,
    fontWeight: "700",
    color: Color.text,
    fontFamily: FontFamily.mono,
  },
  cardRole: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.sans,
    marginTop: 1,
  },
  cardBadges: {
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 1,
    marginTop: 4,
  },
  cardBadgeText: {
    fontSize: font.xs,
    fontWeight: "700",
    fontFamily: FontFamily.display,
    letterSpacing: 0.5,
  },
  cardTask: {
    marginTop: 8,
    backgroundColor: "rgba(0, 0, 0, 0.15)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.02)",
    borderRadius: 4,
    padding: 6,
  },
  cardTaskText: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    lineHeight: 12,
  },
  cardArrow: {
    color: Color.accent,
    marginRight: 4,
  },
  cardFile: {
    marginTop: 4,
    backgroundColor: "rgba(129, 236, 255, 0.03)",
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  cardFileText: {
    fontSize: font.xs,
    color: Color.accent,
    fontFamily: FontFamily.mono,
  },
  cardIconRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.03)",
    paddingTop: 6,
  },
  iconStat: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.display,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  cardMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 6,
  },
  cardMetaText: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
  },
});
