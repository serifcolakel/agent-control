import React from "react";
import { View, Text, StyleSheet, ActivityIndicator, Pressable } from "react-native";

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
        <ActivityIndicator size="large" color="#81ECFF" />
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
    padding: 32,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  loadingText: {
    fontSize: 11,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
    letterSpacing: 0.5,
  },
  errorContainer: {
    padding: 24,
    borderWidth: 1,
    borderColor: "rgba(255, 113, 108, 0.15)",
    backgroundColor: "rgba(255, 113, 108, 0.02)",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  errorIcon: {
    fontSize: 20,
    marginBottom: 4,
  },
  errorTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#FF716C",
    textTransform: "uppercase",
    letterSpacing: 1,
    fontFamily: "Space Grotesk",
  },
  errorText: {
    fontSize: 11,
    color: "#8899AA",
    textAlign: "center",
    fontFamily: "JetBrains Mono",
    lineHeight: 15,
  },
  retryBtn: {
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 113, 108, 0.3)",
    backgroundColor: "transparent",
  },
  retryBtnText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#FF716C",
    textTransform: "uppercase",
    letterSpacing: 1,
    fontFamily: "Space Grotesk",
  },
  emptyContainer: {
    padding: 32,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.1)",
    borderStyle: "dashed",
    backgroundColor: "rgba(255, 255, 255, 0.01)",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  emptyIcon: {
    fontSize: 22,
    opacity: 0.7,
  },
  emptyText: {
    fontSize: 11,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
    textAlign: "center",
  },
});
