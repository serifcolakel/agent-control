import { Pressable, StyleSheet, Text, View } from "react-native";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";

interface TaskDetailModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

export default function TaskDetailModal({ data, onClose }: TaskDetailModalProps) {
  const taskId = String(data?.id || t("taskDetail.defaultTitle"));

  return (
    <View style={styles.container}>
      <View style={styles.tag}>
        <Text style={styles.tagText}>{taskId}</Text>
      </View>

      <View style={styles.body}>
        <Text style={styles.bodyIcon}>{t("taskDetail.issue", { taskId })}</Text>
        <Text style={styles.bodyText}>{t("taskDetail.notAvailable")}</Text>
        <Text style={styles.cursor}>_</Text>
      </View>

      <View style={styles.footer}>
        <Pressable style={styles.closeBtn} onPress={onClose} testID="task-detail-close-button">
          <Text style={styles.closeBtnText}>{t("taskDetail.close")}</Text>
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
    fontSize: font.xs,
    color: Color.error,
    fontFamily: FontFamily.mono,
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
    fontSize: font.sm,
    color: Color.error,
    fontFamily: FontFamily.mono,
    fontWeight: "700",
  },
  bodyText: {
    fontSize: font.mini,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    textAlign: "center",
    lineHeight: 16,
  },
  cursor: {
    fontSize: font.md,
    color: Color.accent,
    fontFamily: FontFamily.mono,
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
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.textTertiary,
    fontFamily: FontFamily.mono,
  },
});
