import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import { getAnalytics } from "@/services/api";
import { ChartBarsIcon } from "@/components/icons/Icons";

interface AnalyticsModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

interface AnalyticsData {
  total_runs: number;
  status_counts: Record<string, number>;
  runs_by_agent: Record<string, number>;
  total_prompt_tokens: number;
  total_completion_tokens: number;
  total_tokens: number;
  total_estimated_cost_usd: number;
}

export default function AnalyticsModal({ onClose: _onClose }: AnalyticsModalProps) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const res = await getAnalytics();
        if (res) setData(res as unknown as AnalyticsData);
      } catch {
        setError(t("analytics.loadError"));
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  if (loading) {
    return (
      <View style={[styles.center, { minHeight: 300 }]}>
        <ActivityIndicator size="large" color={Color.accent} />
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.center, { minHeight: 300 }]}>
        <Text style={styles.errorText}>{error}</Text>
      </View>
    );
  }

  if (!data || data.total_runs === 0) {
    return (
      <View style={[styles.center, { minHeight: 300, gap: 16 }]}>
        <ChartBarsIcon size={48} color={Color.textSecondary} />
        <View style={{ alignItems: "center", gap: 6 }}>
          <Text style={styles.emptyTitle}>{t("analytics.emptyTitle")}</Text>
          <Text style={styles.emptyDesc}>{t("analytics.emptyDesc")}</Text>
        </View>
      </View>
    );
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
      <View style={styles.summaryGrid}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t("analytics.totalRuns")}</Text>
          <Text style={styles.cardValue}>{data.total_runs}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t("analytics.estimatedCost")}</Text>
          <Text style={[styles.cardValue, { color: Color.success }]}>${data.total_estimated_cost_usd.toFixed(4)}</Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>{t("analytics.tokenConsumption")}</Text>
      <View style={styles.tokenBox}>
        <View style={styles.tokenRow}>
          <Text style={styles.tokenLabel}>{t("analytics.promptTokens")}</Text>
          <Text style={styles.tokenValue}>{data.total_prompt_tokens.toLocaleString()}</Text>
        </View>
        <View style={styles.tokenRow}>
          <Text style={styles.tokenLabel}>{t("analytics.completionTokens")}</Text>
          <Text style={styles.tokenValue}>{data.total_completion_tokens.toLocaleString()}</Text>
        </View>
        <View style={[styles.tokenRow, styles.totalRow]}>
          <Text style={styles.tokenLabelTotal}>{t("analytics.totalTokens")}</Text>
          <Text style={styles.tokenValueTotal}>{data.total_tokens.toLocaleString()}</Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>{t("analytics.runStates")}</Text>
      <View style={styles.tokenBox}>
        {Object.entries(data.status_counts).map(([status, count]) => {
          const isSuccess = status === "completed";
          const isWarning = status === "blocked";
          const color = isSuccess ? Color.success : isWarning ? Color.warning : Color.error;
          return (
            <View key={status} style={styles.tokenRow}>
              <Text style={[styles.tokenLabel, { textTransform: "capitalize" }]}>{status}</Text>
              <Text style={[styles.tokenValue, { color }]}>{count}</Text>
            </View>
          );
        })}
        {Object.keys(data.status_counts).length === 0 && (
          <Text style={styles.emptyText}>{t("analytics.noExecutions")}</Text>
        )}
      </View>

      <Text style={styles.sectionTitle}>{t("analytics.runsPerAgent")}</Text>
      <View style={styles.tokenBox}>
        {Object.entries(data.runs_by_agent).map(([agent, count]) => (
          <View key={agent} style={styles.tokenRow}>
            <Text style={styles.tokenLabel}>{agent}</Text>
            <Text style={styles.tokenValue}>{count}</Text>
          </View>
        ))}
        {Object.keys(data.runs_by_agent).length === 0 && (
          <Text style={styles.emptyText}>{t("analytics.noActiveAgents")}</Text>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingBottom: 24,
  },
  center: {
    justifyContent: "center",
    alignItems: "center",
  },
  errorText: {
    color: Color.error,
    fontSize: font.base,
    fontFamily: FontFamily.mono,
  },
  summaryGrid: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 16,
  },
  card: {
    flex: 1,
    backgroundColor: Color.bg,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.08)",
  },
  cardTitle: {
    color: Color.textSecondary,
    fontSize: font.xs,
    fontWeight: "600",
    marginBottom: 6,
  },
  cardValue: {
    color: Color.accent,
    fontSize: font.xl,
    fontWeight: "bold",
    fontFamily: FontFamily.mono,
  },
  sectionTitle: {
    color: Color.text,
    fontSize: font.md,
    fontWeight: "bold",
    fontFamily: FontFamily.mono,
    marginTop: 18,
    marginBottom: 8,
  },
  tokenBox: {
    backgroundColor: Color.bg,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.08)",
    gap: 10,
  },
  tokenRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  tokenLabel: {
    color: Color.textSecondary,
    fontSize: font.sm,
  },
  tokenValue: {
    color: Color.text,
    fontSize: font.sm,
    fontWeight: "600",
    fontFamily: FontFamily.mono,
  },
  totalRow: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.05)",
    paddingTop: 10,
    marginTop: 4,
  },
  tokenLabelTotal: {
    color: Color.text,
    fontSize: font.sm,
    fontWeight: "bold",
  },
  tokenValueTotal: {
    color: Color.accent,
    fontSize: font.sm,
    fontWeight: "bold",
    fontFamily: FontFamily.mono,
  },
  emptyText: {
    color: Color.textSecondary,
    fontSize: font.sm,
    textAlign: "center",
    paddingVertical: 12,
  },
  emptyTitle: {
    color: Color.text,
    fontSize: font.base,
    fontWeight: "bold",
    fontFamily: FontFamily.mono,
    textAlign: "center",
  },
  emptyDesc: {
    color: Color.textSecondary,
    fontSize: font.sm,
    textAlign: "center",
    maxWidth: 280,
  },
});
