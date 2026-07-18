import { Pressable, StyleSheet, Text, View } from "react-native";
import StatusBadge from "@/components/shared/StatusBadge";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import { useUiStore } from "@/stores/uiStore";
import type { Agent, AgentState } from "@/types";

interface AgentCardProps {
  agent: Agent;
  state?: AgentState;
}

export default function AgentCard({ agent, state }: AgentCardProps) {
  const selectAgent = useUiStore((s) => s.selectAgent);
  const activeStatus = state?.status || "Offline";
  const taskLabel = state?.task || agent.task_source?.type || "—";

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      onPress={() => selectAgent(agent.id)}
      testID={`agent-card-${agent.id}`}
    >
      <View style={styles.topRow}>
        <View style={styles.nameRow}>
          {agent.emoji ? <Text style={styles.emoji}>{agent.emoji}</Text> : null}
          <View>
            <Text style={styles.name}>{agent.role || agent.id}</Text>
            <Text style={styles.id}>{agent.id}</Text>
          </View>
        </View>
        <StatusBadge status={activeStatus} size="md" />
      </View>

      <View style={styles.detailRow}>
        <View style={styles.detail}>
          <Text style={styles.detailLabel}>{t("agent.provider")}</Text>
          <Text style={styles.detailValue}>{agent.provider || "—"}</Text>
        </View>
        <View style={styles.detail}>
          <Text style={styles.detailLabel}>{t("agent.model")}</Text>
          <Text style={styles.detailValue} numberOfLines={1}>
            {agent.model || "—"}
          </Text>
        </View>
      </View>

      <View style={styles.detailRow}>
        <View style={styles.detail}>
          <Text style={styles.detailLabel}>{t("agent.task")}</Text>
          <Text style={styles.detailValue} numberOfLines={1}>
            {taskLabel}
          </Text>
        </View>
        {state?.room ? (
          <View style={styles.detail}>
            <Text style={styles.detailLabel}>{t("agent.room")}</Text>
            <Text style={styles.detailValue}>{state.room}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#0F1A2E",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.08)",
    padding: 16,
    gap: 12,
  },
  cardPressed: {
    opacity: 0.85,
    borderColor: "rgba(129, 236, 255, 0.25)",
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  emoji: {
    fontSize: font.xxl,
  },
  name: {
    fontSize: font.md,
    fontWeight: "600",
    color: Color.text,
  },
  id: {
    fontSize: font.mini,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    marginTop: 1,
  },
  detailRow: {
    flexDirection: "row",
    gap: 16,
  },
  detail: {
    flex: 1,
  },
  detailLabel: {
    fontSize: font.xs,
    color: "rgba(136, 153, 170, 0.6)",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  detailValue: {
    fontSize: font.base,
    color: Color.text,
  },
});
