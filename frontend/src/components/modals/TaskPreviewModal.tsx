import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { getAgentTaskPreview } from "@/services/api";
import { useAgentStore } from "@/stores/agentStore";

interface TaskPreviewModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

interface LocalTask {
  id: string;
  title: string;
  bucket: string;
  size_bytes: number;
}

interface GitHubIssue {
  identifier: string;
  title: string;
  url: string;
  state: string;
  labels: string[];
  description_preview?: string;
}

interface PreviewData {
  source: string;
  path?: string;
  repo?: string;
  buckets?: Record<string, LocalTask[]>;
  items?: GitHubIssue[];
  error?: string;
}

const BUCKET_COLORS: Record<string, string> = {
  todo: Color.accent,
  "in-progress": "#F4A261",
  done: Color.success,
  blocked: Color.error,
};

function truncate(str: string, len: number): string {
  if (!str || str.length <= len) return str;
  return `${str.slice(0, len)}...`;
}

export default function TaskPreviewModal({ data, onClose }: TaskPreviewModalProps) {
  const agents = useAgentStore((s) => s.agents);
  const agentId = String(data?.id || "");
  const resolvedAgentId = agentId || agents[0]?.id || "";

  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchPreview = useCallback(async () => {
    if (!resolvedAgentId) return;
    setLoading(true);
    setError(null);
    try {
      const res = (await getAgentTaskPreview(resolvedAgentId)) as unknown as PreviewData;
      if (res?.error) {
        setError(res.error);
      } else {
        setPreview(res);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to fetch task preview");
    } finally {
      setLoading(false);
    }
  }, [resolvedAgentId]);

  useEffect(() => {
    fetchPreview();
  }, [fetchPreview]);

  const agent = agents.find((a) => a.id === resolvedAgentId);

  const allLocalTasks: LocalTask[] = [];
  if (preview?.buckets) {
    for (const [bucket, items] of Object.entries(preview.buckets)) {
      for (const t of items) {
        allLocalTasks.push({ ...t, bucket });
      }
    }
  }

  const tasksCount = preview?.source === "local" ? allLocalTasks.length : preview?.items?.length || 0;

  return (
    <View style={styles.container}>
      <Text style={styles.agentLabel}>AGENT — {agent?.role || agentId || "— —"}</Text>

      <View style={styles.statusRow}>
        <Text style={[styles.statusIcon, { color: loading ? Color.accent : error ? Color.error : Color.success }]}>
          {loading ? "▶" : error ? "✖" : "●"}
        </Text>
        <Text style={[styles.statusText, { color: loading ? Color.accent : error ? Color.error : Color.success }]}>
          {loading
            ? "Fetching active task queue..."
            : error
              ? `Error: ${error}`
              : "Active tasks retrieved successfully."}
        </Text>
      </View>

      {preview && !error && (
        <View style={styles.detailsBox}>
          <Text style={styles.detailsText}>
            <Text style={styles.detailsLabel}>Source Type: </Text>
            {(preview.source || "").toUpperCase()}
            {preview.source === "local" && preview.path ? (
              <Text>
                {" "}
                | <Text style={styles.detailsLabel}>Path: </Text>
                {preview.path}
              </Text>
            ) : preview.source === "github" && preview.repo ? (
              <Text>
                {" "}
                | <Text style={styles.detailsLabel}>Repository: </Text>
                {preview.repo}
              </Text>
            ) : null}
          </Text>
        </View>
      )}

      <ScrollView style={styles.taskList} contentContainerStyle={{ gap: 8, paddingBottom: 8 }}>
        {loading && (
          <View style={styles.center}>
            <ActivityIndicator size="small" color={Color.accent} />
            <Text style={styles.loadingText}>Querying task tracker adapter...</Text>
          </View>
        )}

        {!loading && error && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {!loading && !error && preview?.source === "local" && allLocalTasks.length === 0 && (
          <Text style={styles.emptyText}>No task files (*.md) found in local directories.</Text>
        )}

        {!loading &&
          !error &&
          preview?.source === "local" &&
          allLocalTasks.map((t, i) => {
            const color = BUCKET_COLORS[t.bucket] || Color.textSecondary;
            const sizeKB = (t.size_bytes / 1024).toFixed(1);
            return (
              <View key={`${t.id}-${i}`} style={styles.taskCard}>
                <View style={styles.taskInfo}>
                  <Text style={styles.taskTitle}>{truncate(t.title, 60)}</Text>
                  <Text style={styles.taskMeta}>
                    File: {t.id}.md ({sizeKB} KB)
                  </Text>
                </View>
                <View style={[styles.bucketBadge, { borderColor: `${color}33` }]}>
                  <Text style={[styles.bucketText, { color }]}>{t.bucket}</Text>
                </View>
              </View>
            );
          })}

        {!loading && !error && preview?.source === "github" && (preview.items || []).length === 0 && (
          <Text style={styles.emptyText}>No open issues found matching task criteria.</Text>
        )}

        {!loading &&
          !error &&
          preview?.source === "github" &&
          (preview.items || []).map((t, i) => {
            const stateColor = t.state === "open" ? Color.success : Color.textSecondary;
            return (
              <Pressable
                key={`${t.identifier}-${i}`}
                style={styles.issueCard}
                onPress={() => {
                  if (t.url && typeof window !== "undefined") window.open(t.url, "_blank");
                }}
                testID={`task-preview-issue-card-${t.identifier || i}`}
              >
                <View style={styles.issueHeader}>
                  <Text style={styles.issueIdentifier}>{t.identifier}</Text>
                  <Text style={[styles.issueState, { color: stateColor }]}>{(t.state || "").toUpperCase()}</Text>
                </View>
                <Text style={styles.issueTitle}>{t.title}</Text>
                {t.description_preview && <Text style={styles.issueDesc}>{truncate(t.description_preview, 120)}</Text>}
                {t.labels && t.labels.length > 0 && (
                  <View style={styles.labelRow}>
                    {t.labels.map((l, j) => (
                      <View key={`${t.identifier}-${l}-${j}`} style={styles.labelPill}>
                        <Text style={styles.labelText}>{l}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </Pressable>
            );
          })}
      </ScrollView>

      <View style={styles.footer}>
        <Text style={styles.countText}>{tasksCount} tasks found</Text>
        <View style={styles.footerActions}>
          <Pressable style={styles.closeBtn} onPress={onClose} testID="task-preview-close-button">
            <Text style={styles.closeBtnText}>CLOSE</Text>
          </Pressable>
          <Pressable
            style={[styles.refreshBtn, loading && styles.refreshBtnDisabled]}
            onPress={fetchPreview}
            disabled={loading}
            testID="task-preview-refresh-button"
          >
            {loading ? (
              <ActivityIndicator size="small" color={Color.bg} />
            ) : (
              <Text style={styles.refreshBtnText}>↻ REFRESH</Text>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 14,
    flex: 1,
    minHeight: 400,
  },
  agentLabel: {
    fontSize: font.mini,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  statusIcon: {
    fontSize: font.md,
  },
  statusText: {
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
    flex: 1,
  },
  detailsBox: {
    backgroundColor: "rgba(0,0,0,0.2)",
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.03)",
    padding: 8,
  },
  detailsText: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
  },
  detailsLabel: {
    color: Color.accent,
    fontWeight: "700",
  },
  taskList: {
    flex: 1,
    minHeight: 200,
  },
  center: {
    alignItems: "center",
    paddingVertical: 20,
    gap: 8,
  },
  loadingText: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
  },
  emptyText: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    textAlign: "center",
    paddingVertical: 20,
  },
  errorBox: {
    padding: 12,
    backgroundColor: "rgba(255,113,108,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,113,108,0.15)",
    borderRadius: 4,
  },
  errorText: {
    fontSize: font.xs,
    color: Color.error,
    fontFamily: FontFamily.mono,
  },
  taskCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    padding: 10,
    backgroundColor: "rgba(255,255,255,0.02)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.04)",
    borderRadius: 4,
  },
  taskInfo: {
    flex: 1,
  },
  taskTitle: {
    fontSize: font.xs,
    color: Color.text,
    fontFamily: FontFamily.mono,
    fontWeight: "600",
  },
  taskMeta: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    marginTop: 2,
  },
  bucketBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
    borderWidth: 1,
  },
  bucketText: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  issueCard: {
    padding: 12,
    backgroundColor: "rgba(255,255,255,0.02)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.04)",
    borderRadius: 4,
    gap: 4,
  },
  issueHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  issueIdentifier: {
    fontSize: font.xs,
    color: Color.accent,
    fontFamily: FontFamily.mono,
    fontWeight: "700",
    flex: 1,
  },
  issueState: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    fontWeight: "700",
  },
  issueTitle: {
    fontSize: font.mini,
    color: Color.text,
    fontWeight: "600",
  },
  issueDesc: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    lineHeight: 13,
    backgroundColor: "rgba(0,0,0,0.15)",
    padding: 6,
    borderRadius: 2,
    marginVertical: 2,
  },
  labelRow: {
    flexDirection: "row",
    gap: 4,
    flexWrap: "wrap",
    marginTop: 2,
  },
  labelPill: {
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  labelText: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.04)",
  },
  countText: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
  },
  footerActions: {
    flexDirection: "row",
    gap: 8,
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
  refreshBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 4,
    backgroundColor: Color.accent,
    alignItems: "center",
    minWidth: 90,
  },
  refreshBtnDisabled: {
    opacity: 0.6,
  },
  refreshBtnText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.bg,
    fontFamily: FontFamily.mono,
  },
});
