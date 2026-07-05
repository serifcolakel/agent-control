import type React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Color, FontFamily, Spacing } from "@/constants/theme";
import { font } from "@/constants/typography";

interface QueryStateProps {
  isLoading?: boolean;
  error?: Error | string | null;
  isEmpty?: boolean;
  emptyMessage?: string;
  onRetry?: () => void;
  children: React.ReactNode;
}

export default function QueryState({
  isLoading,
  error,
  isEmpty,
  emptyMessage = "No items found",
  onRetry,
  children,
}: QueryStateProps) {
  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Color.accent} />
        <Text style={styles.loadingText}>Loading data...</Text>
      </View>
    );
  }

  if (error) {
    const errorMsg = typeof error === "string" ? error : error.message || "An error occurred";
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorIcon}>⚠️</Text>
        <Text style={styles.errorTitle}>Connection Failed</Text>
        <Text style={styles.errorText}>{errorMsg}</Text>
        {onRetry && (
          <Pressable style={styles.retryBtn} onPress={onRetry}>
            <Text style={styles.retryBtnText}>Retry Connection</Text>
          </Pressable>
        )}
      </View>
    );
  }

  if (isEmpty) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyIcon}>📭</Text>
        <Text style={styles.emptyText}>{emptyMessage}</Text>
      </View>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  center: {
    padding: Spacing.five,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
  },
  loadingText: {
    fontSize: font.mini,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    letterSpacing: 0.5,
  },
  errorContainer: {
    padding: Spacing.six,
    borderWidth: 1,
    borderColor: "rgba(255, 113, 108, 0.15)",
    backgroundColor: "rgba(255, 113, 108, 0.02)",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
  },
  errorIcon: {
    fontSize: font.xl,
    marginBottom: Spacing.one,
  },
  errorTitle: {
    fontSize: font.sm,
    fontWeight: "700",
    color: Color.error,
    textTransform: "uppercase",
    letterSpacing: 1,
    fontFamily: FontFamily.display,
  },
  errorText: {
    fontSize: font.mini,
    color: Color.textSecondary,
    textAlign: "center",
    fontFamily: FontFamily.mono,
    lineHeight: font.mini * 1.4,
  },
  retryBtn: {
    marginTop: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderWidth: 1,
    borderColor: "rgba(255, 113, 108, 0.3)",
    backgroundColor: "transparent",
  },
  retryBtnText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.error,
    textTransform: "uppercase",
    letterSpacing: 1,
    fontFamily: FontFamily.display,
  },
  emptyContainer: {
    padding: Spacing.five,
    borderWidth: 1,
    borderColor: Color.accentDimLight,
    borderStyle: "dashed",
    backgroundColor: "rgba(255, 255, 255, 0.01)",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
  },
  emptyIcon: {
    fontSize: font.xxl,
    opacity: 0.7,
  },
  emptyText: {
    fontSize: font.mini,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    textAlign: "center",
  },
});
