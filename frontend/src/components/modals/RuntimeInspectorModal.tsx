import { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Pressable } from "react-native";
import { getRuntimeInspector } from "@/services/api";
import type { RuntimeInspectEntry } from "@/types";
import { Color, FontFamily, Spacing } from "@/constants/theme";
import { font } from "@/constants/typography";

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
      const normalized: RuntimeInspectEntry[] = Array.isArray(data)
        ? data
        : (data as any)?.items
          ? (data as any).items
          : typeof data === "object" && data !== null
            ? Object.entries(data).map(([id, val]) => ({ id, ...(val as any) } as RuntimeInspectEntry))
            : [];
      setEntries(normalized);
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
        <ActivityIndicator size="large" color={Color.accent} />
      </View>
    );
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false}>
      <View style={styles.container}>
        <View style={styles.headerRow}>
          <Text style={styles.sectionTitle}>Runtime Inspector</Text>
          <Pressable onPress={fetchInspector} style={styles.refreshBtn}>
            <Text style={styles.refreshBtnText}>Refresh</Text>
          </Pressable>
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <View style={styles.section}>
          {entries.map((entry) => {
            const db = entry.db || { exists: false };
            const tables = db.tables || {};
            const lock = entry.lock || { exists: false };
            const events = db.last_events || [];

            return (
              <View key={entry.id} style={styles.card}>
                {/* Card Header: Agent ID and DB Status */}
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
                        { color: db.exists ? Color.success : Color.error },
                      ]}
                    >
                      {db.error ? "DB Error" : db.exists ? "DB OK" : "DB MISS"}
                    </Text>
                  </View>
                </View>

                {db.error ? (
                  <Text style={styles.errorLabel}>DB Error: {db.error}</Text>
                ) : null}

                {/* Meta rows */}
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>DB:</Text>
                  <Text style={styles.metaValue} numberOfLines={1}>
                    {entry.db_path || "-"}
                  </Text>
                </View>
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>LOCK:</Text>
                  <Text style={styles.metaValue} numberOfLines={1}>
                    {entry.lock_path || "-"}
                  </Text>
                </View>

                {/* KV Grid (runs, handoffs, cooldowns, agent_events, kv_store) */}
                <View style={styles.kvGrid}>
                  <View style={styles.kvCol}>
                    <Text style={styles.kvKey}>runs</Text>
                    <Text style={styles.kvVal}>{tables.runs ?? "-"}</Text>
                  </View>
                  <View style={styles.kvCol}>
                    <Text style={styles.kvKey}>handoffs</Text>
                    <Text style={styles.kvVal}>{tables.handoffs ?? "-"}</Text>
                  </View>
                  <View style={styles.kvCol}>
                    <Text style={styles.kvKey}>cooldowns</Text>
                    <Text style={styles.kvVal}>{tables.cooldowns ?? "-"}</Text>
                  </View>
                  <View style={styles.kvCol}>
                    <Text style={styles.kvKey}>events</Text>
                    <Text style={styles.kvVal}>{tables.agent_events ?? "-"}</Text>
                  </View>
                  <View style={[styles.kvCol, { borderRightWidth: 0 }]}>
                    <Text style={styles.kvKey}>kv_store</Text>
                    <Text style={styles.kvVal}>{tables.kv_store ?? "-"}</Text>
                  </View>
                </View>

                {/* Last Events */}
                <Text style={styles.subTitle}>Last Events</Text>
                <View style={styles.eventsBox}>
                  {events.length === 0 ? (
                    <Text style={styles.eventText}>No events</Text>
                  ) : (
                    events.filter(Boolean).map((e, index) => {
                      const ts = e.created_at?.split("T")[1]?.slice(0, 8) || "";
                      const tid = e.task_identifier || "-";
                      const title = e.task_title || "";
                      return (
                        <Text key={index} style={styles.eventText} numberOfLines={1}>
                          [{ts}] {e.event_type} · {tid} {title}
                        </Text>
                      );
                    })
                  )}
                </View>

                {/* Lock Content */}
                <Text style={styles.subTitle}>Lock Content</Text>
                <View style={styles.lockBox}>
                  <Text style={styles.lockTextMono}>
                    {lock.exists ? lock.content || "(empty)" : "No lock file"}
                  </Text>
                </View>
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
    gap: 14,
    paddingBottom: 24,
    padding: 16,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  refreshBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.25)",
    backgroundColor: "transparent",
  },
  refreshBtnText: {
    fontSize: font.xs,
    color: Color.accent,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1,
    fontFamily: FontFamily.sans,
  },
  sectionTitle: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.textMuted,
    textTransform: "uppercase",
    letterSpacing: 1.2,
    fontFamily: FontFamily.mono,
  },
  section: {
    gap: 14,
  },
  card: {
    backgroundColor: Color.input,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    padding: 12,
    gap: 8,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  agentId: {
    fontSize: font.sm,
    fontWeight: "700",
    color: Color.text,
    fontFamily: FontFamily.mono,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
  },
  statusBadgeOk: {
    borderColor: "rgba(16, 185, 129, 0.2)",
    backgroundColor: "rgba(16, 185, 129, 0.05)",
  },
  statusBadgeMissing: {
    borderColor: "rgba(255, 113, 108, 0.2)",
    backgroundColor: "rgba(255, 113, 108, 0.05)",
  },
  statusText: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    fontWeight: "600",
  },
  errorLabel: {
    color: Color.error,
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    marginVertical: 2,
  },
  metaRow: {
    flexDirection: "row",
    gap: 6,
  },
  metaLabel: {
    fontSize: 9.5,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    width: 42,
  },
  metaValue: {
    fontSize: 9.5,
    fontFamily: FontFamily.mono,
    color: Color.textSecondary,
    flex: 1,
  },
  kvGrid: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.14)",
    backgroundColor: Color.cardAlt,
    paddingVertical: 6,
    marginVertical: 4,
  },
  kvCol: {
    flex: 1,
    alignItems: "center",
    borderRightWidth: 1,
    borderRightColor: "rgba(129, 236, 255, 0.14)",
  },
  kvKey: {
    fontSize: 8.5,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    textTransform: "uppercase",
    marginBottom: 2,
  },
  kvVal: {
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
    color: Color.accent,
    fontWeight: "700",
  },
  subTitle: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    textTransform: "uppercase",
    marginTop: 4,
    letterSpacing: 0.5,
  },
  eventsBox: {
    backgroundColor: "rgba(0, 0, 0, 0.25)",
    borderWidth: 0.5,
    borderColor: "rgba(255, 255, 255, 0.04)",
    padding: 8,
    gap: 4,
  },
  eventText: {
    fontSize: 8.5,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    lineHeight: 13,
  },
  lockBox: {
    backgroundColor: "rgba(0, 0, 0, 0.25)",
    borderWidth: 0.5,
    borderColor: "rgba(255, 255, 255, 0.04)",
    padding: 8,
  },
  lockTextMono: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
  },
  empty: {
    alignItems: "center",
    paddingVertical: 32,
  },
  emptyText: {
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
  },
  errorText: {
    color: Color.error,
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
    textAlign: "center",
  },
});
