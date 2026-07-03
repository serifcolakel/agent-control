import { View, Text, StyleSheet } from "react-native";
import type { AgentStatus } from "@/types";

const STATUS_COLORS: Record<AgentStatus, string> = {
  Standby: "#8899AA",
  Working: "#81ECFF",
  Idle: "#FFD709",
  Blocked: "#FF716C",
  Error: "#ef4444",
  Ready: "#10B981",
  Offline: "#4a5568",
  Executing: "#81ECFF",
};

interface StatusBadgeProps {
  status: AgentStatus;
  size?: "sm" | "md";
}

export default function StatusBadge({ status, size = "sm" }: StatusBadgeProps) {
  const color = STATUS_COLORS[status] || "#8899AA";
  const dotSize = size === "md" ? 10 : 7;
  const fontSize = size === "md" ? 12 : 10;

  return (
    <View style={[styles.badge, { backgroundColor: `${color}18` }]}>
      <View style={[styles.dot, { width: dotSize, height: dotSize, backgroundColor: color }]} />
      <Text style={[styles.text, { color, fontSize }]}>{status}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  dot: {
    borderRadius: 999,
  },
  text: {
    fontWeight: "600",
  },
});
