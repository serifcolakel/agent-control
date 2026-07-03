import { View, Text, StyleSheet, Pressable } from "react-native";

interface TaskDetailModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

export default function TaskDetailModal({ data, onClose }: TaskDetailModalProps) {
  const taskId = String(data?.id || "TASK_DETAIL_VIEW");

  return (
    <View style={styles.container}>
      <View style={styles.tag}>
        <Text style={styles.tagText}>{taskId}</Text>
      </View>

      <View style={styles.body}>
        <Text style={styles.bodyIcon}>ISSUE: {taskId}</Text>
        <Text style={styles.bodyText}>
          Task detail viewer not available — Linear integration has been removed.
        </Text>
        <Text style={styles.cursor}>_</Text>
      </View>

      <View style={styles.footer}>
        <Pressable style={styles.closeBtn} onPress={onClose}>
          <Text style={styles.closeBtnText}>CLOSE</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 16,
    minHeight: 200,
    flex: 1,
  },
  tag: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(255,113,108,0.12)",
    borderWidth: 1,
    borderColor: "rgba(255,113,108,0.25)",
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  tagText: {
    fontSize: 10,
    color: "#FF716C",
    fontFamily: "JetBrains Mono",
    fontWeight: "700",
  },
  body: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    paddingVertical: 20,
  },
  bodyIcon: {
    fontSize: 12,
    color: "#FF716C",
    fontFamily: "JetBrains Mono",
    fontWeight: "700",
  },
  bodyText: {
    fontSize: 11,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
    textAlign: "center",
    lineHeight: 16,
  },
  cursor: {
    fontSize: 14,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
    opacity: 0.7,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.04)",
  },
  closeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 4,
    borderWidth: 0.5,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "#17202C",
  },
  closeBtnText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#A5ABB8",
    fontFamily: "JetBrains Mono",
  },
});
