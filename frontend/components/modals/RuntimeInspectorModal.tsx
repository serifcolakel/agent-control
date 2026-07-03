import { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Pressable } from "react-native";
import { getRuntimeInspector } from "@/services/api";
import type { RuntimeInspectEntry } from "@/types";

interface RuntimeInspectorModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

export default function RuntimeInspectorModal({ onClose: _onClose }: RuntimeInspectorModalProps) {
  const [entries, setEntries] = useState<RuntimeInspectEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchInspector = async () => {
    try {
      const data = await getRuntimeInspector();
      setEntries(data || []);
    } catch (err: any) {
      setError("Failed to fetch runtime inspector data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInspector();
  }, []);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#81ECFF" />
      </View>
    );
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false}>
      <View style={styles.container}>
        <View style={styles.headerRow}>
          <Text style={styles.sectionTitle}>Databases</Text>
          <Pressable onPress={fetchInspector} style={styles.refreshBtn}>
            <Text style={styles.refreshBtnText}>Refresh</Text>
          </Pressable>
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <View style={styles.section}>
          {entries.map((entry) => {
            const db = entry.db || { exists: false };
            const tables = db.tables || {};
            const tableEntries = Object.entries(tables).filter(([_, size]) => size !== null);

            return (
              <View key={entry.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.agentId}>{entry.id}</Text>
                  <View
                    style={[
                      styles.statusBadge,
                      db.exists ? styles.statusBadgeOk : styles.statusBadgeMissing,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        { color: db.exists ? "#10B981" : "#FF716C" },
                      ]}
                    >
                      {db.exists ? "Exists" : "No DB Found"}
                    </Text>
                  </View>
                </View>

                <View style={styles.cardRow}>
                  <Text style={styles.rowLabel}>Path</Text>
                  <Text style={styles.rowValueMono} numberOfLines={1}>
                    {entry.db_path}
                  </Text>
                </View>

                {db.exists && tableEntries.length > 0 ? (
                  <View style={styles.tablesWrap}>
                    <Text style={styles.tablesTitle}>Tables & Rows</Text>
                    {tableEntries.map(([tableName, count]) => (
                      <View key={tableName} style={styles.tableRow}>
                        <Text style={styles.tableName}>{tableName}</Text>
                        <Text style={styles.tableCount}>{count}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {db.error ? (
                  <Text style={styles.errorLabel}>DB Error: {db.error}</Text>
                ) : null}
              </View>
            );
          })}
        </View>

        <Text style={[styles.sectionTitle, { marginTop: 16 }]}>Locks</Text>
        <View style={styles.section}>
          {entries.map((entry) => {
            const lock = entry.lock || { exists: false };
            return (
              <View key={`lock-${entry.id}`} style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.agentId}>{entry.id}</Text>
                  <View
                    style={[
                      styles.lockBadge,
                      lock.exists
                        ? styles.lockBadgeLocked
                        : styles.lockBadgeUnlocked,
                    ]}
                  >
                    <View
                      style={[
                        styles.lockDot,
                        { backgroundColor: lock.exists ? "#FF716C" : "#10B981" },
                      ]}
                    />
                    <Text
                      style={[
                        styles.lockText,
                        { color: lock.exists ? "#FF716C" : "#10B981" },
                      ]}
                    >
                      {lock.exists ? "Locked" : "Unlocked"}
                    </Text>
                  </View>
                </View>

                <View style={styles.cardRow}>
                  <Text style={styles.rowLabel}>Lock Path</Text>
                  <Text style={styles.rowValueMono} numberOfLines={1}>
                    {entry.lock_path}
                  </Text>
                </View>

                {lock.exists && lock.content ? (
                  <View style={styles.lockContent}>
                    <Text style={styles.lockContentTitle}>PID / Content</Text>
                    <Text style={styles.lockContentText}>{lock.content}</Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>

        {entries.length === 0 && (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No agent runtime state found</Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: {
    padding: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  container: {
    gap: 12,
    paddingBottom: 20,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  refreshBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "rgba(129, 236, 255, 0.1)",
  },
  refreshBtnText: {
    fontSize: 11,
    color: "#81ECFF",
    fontWeight: "600",
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#8899AA",
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  section: {
    gap: 10,
  },
  card: {
    backgroundColor: "#080F18",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.08)",
    padding: 14,
    gap: 6,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  agentId: {
    fontSize: 14,
    fontWeight: "600",
    color: "#E8EEFC",
    fontFamily: "JetBrains Mono",
  },
  cardRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  rowLabel: {
    fontSize: 11,
    color: "#8899AA",
  },
  rowValueMono: {
    fontSize: 10,
    color: "#C8D0DC",
    fontFamily: "JetBrains Mono",
    flex: 1,
    textAlign: "right",
    marginLeft: 12,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  statusBadgeOk: {
    backgroundColor: "rgba(16, 185, 129, 0.1)",
  },
  statusBadgeMissing: {
    backgroundColor: "rgba(255, 113, 108, 0.1)",
  },
  statusText: {
    fontSize: 10,
    fontWeight: "600",
  },
  tablesWrap: {
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.04)",
    paddingTop: 6,
  },
  tablesTitle: {
    fontSize: 10,
    color: "#81ECFF",
    fontWeight: "700",
    textTransform: "uppercase",
    marginBottom: 4,
  },
  tableRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 2,
  },
  tableName: {
    fontSize: 11,
    fontFamily: "JetBrains Mono",
    color: "#8899AA",
  },
  tableCount: {
    fontSize: 11,
    fontFamily: "JetBrains Mono",
    color: "#C8D0DC",
    fontWeight: "600",
  },
  lockBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  lockBadgeLocked: {
    backgroundColor: "rgba(255, 113, 108, 0.1)",
  },
  lockBadgeUnlocked: {
    backgroundColor: "rgba(16, 185, 129, 0.1)",
  },
  lockDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
  },
  lockText: {
    fontSize: 11,
    fontWeight: "600",
  },
  lockContent: {
    marginTop: 6,
    backgroundColor: "#0F1A2E",
    padding: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.1)",
  },
  lockContentTitle: {
    fontSize: 9,
    color: "#8899AA",
    fontWeight: "700",
    textTransform: "uppercase",
  },
  lockContentText: {
    fontSize: 11,
    fontFamily: "JetBrains Mono",
    color: "#81ECFF",
    marginTop: 2,
  },
  empty: {
    alignItems: "center",
    paddingVertical: 32,
  },
  emptyText: {
    fontSize: 14,
    color: "#8899AA",
  },
  errorText: {
    color: "#FF716C",
    fontSize: 13,
    textAlign: "center",
    marginVertical: 10,
  },
  errorLabel: {
    color: "#FF716C",
    fontSize: 11,
    marginTop: 4,
  },
});
