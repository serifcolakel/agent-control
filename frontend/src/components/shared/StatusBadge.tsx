import { StyleSheet, Text, View } from "react-native";
import { Color, Spacing } from "@/constants/theme";
import { font } from "@/constants/typography";
import type { AgentStatus } from "@/types";

const STATUS_COLORS: Record<AgentStatus, string> = {
  Standby: Color.textSecondary,
  Working: Color.accent,
  Idle: Color.warning,
  Blocked: Color.error,
  Error: Color.error,
  Ready: Color.success,
  Offline: Color.textMuted,
  Executing: Color.accent,
};

interface StatusBadgeProps {
  status: AgentStatus;
  size?: "sm" | "md";
}

export default function StatusBadge({ status, size = "sm" }: StatusBadgeProps) {
  const color = STATUS_COLORS[status] || Color.textSecondary;
  const dotSize = size === "md" ? 10 : 7;
  const textSize = size === "md" ? font.sm : font.xs;

  return (
    <View style={[styles.badge, { backgroundColor: `${color}18` }]}>
      <View style={[styles.dot, { width: dotSize, height: dotSize, backgroundColor: color }]} />
      <Text style={[styles.text, { color, fontSize: textSize }]}>{status}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one + 1,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half + 1,
    borderRadius: 10,
  },
  dot: {
    borderRadius: 999,
  },
  text: {
    fontWeight: "600",
  },
});
