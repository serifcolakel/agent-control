import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import { testProvider } from "@/services/api";
import { useAgentStore } from "@/stores/agentStore";

interface ProviderTestModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

interface TestResult {
  ok: boolean;
  exit_code: number | null;
  elapsed_s: number;
  command: string;
  stdout: string;
  stderr: string;
  error?: string;
}

export default function ProviderTestModal({ data, onClose }: ProviderTestModalProps) {
  const agents = useAgentStore((s) => s.agents);

  const [agentLabel, setAgentLabel] = useState("— —");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);

  const agentId = String(data?.id || "");
  const resolvedAgentId = agentId || agents[0]?.id || "";

  useEffect(() => {
    const agent = agents.find((a) => a.id === resolvedAgentId);
    setAgentLabel(agent?.role || agent?.id || "— —");
  }, [agents, resolvedAgentId]);

  const runTest = useCallback(async () => {
    const id = resolvedAgentId;
    if (!id) return;
    setRunning(true);
    setResult(null);
    setError(null);
    const start = Date.now();
    try {
      const res = (await testProvider(id)) as {
        ok?: boolean;
        error?: string;
        exit_code?: number | null;
        elapsed_s?: number;
        command?: string;
        stdout?: string;
        stderr?: string;
      };
      const elapsedSec = ((Date.now() - start) / 1000).toFixed(1);
      setElapsed(Number.parseFloat(elapsedSec));
      if (res.error) {
        setResult({
          ok: false,
          exit_code: res.exit_code ?? null,
          elapsed_s: res.elapsed_s ?? Number.parseFloat(elapsedSec),
          command: res.command || "",
          stdout: res.stdout || "",
          stderr: res.stderr || res.error || "",
          error: res.error,
        });
      } else {
        setResult({
          ok: !!res.ok,
          exit_code: res.exit_code ?? null,
          elapsed_s: res.elapsed_s ?? Number.parseFloat(elapsedSec),
          command: res.command || "",
          stdout: res.stdout || "",
          stderr: res.stderr || "",
        });
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : t("providerTest.errors.requestFailed"));
    } finally {
      setRunning(false);
    }
  }, [resolvedAgentId]);

  useEffect(() => {
    runTest();
  }, [runTest]);

  const statusIcon = running ? "▶" : error ? "✖" : result?.ok ? "✔" : result ? "✖" : "▶";

  const statusColor = running
    ? Color.accent
    : error
      ? Color.error
      : result?.ok
        ? Color.success
        : result
          ? Color.error
          : Color.textSecondary;

  const statusText = running
    ? t("providerTest.running")
    : error
      ? `${t("providerTest.errorPrefix")}${error}`
      : result?.ok
        ? t("providerTest.success")
        : result
          ? t("providerTest.nonZero")
          : t("providerTest.awaiting");

  const exitCodeColor =
    result?.exit_code === 0 ? Color.success : result?.exit_code != null ? Color.error : Color.textSecondary;

  const resultColor = result?.ok ? Color.success : result ? Color.error : Color.textSecondary;

  return (
    <View style={styles.container}>
      <Text style={styles.agentLabel}>
        {t("providerTest.agentPrefix")}
        {agentLabel}
      </Text>

      <View style={styles.statusRow}>
        <Text style={[styles.statusIcon, { color: statusColor }]}>{statusIcon}</Text>
        <Text style={[styles.statusText, { color: statusColor }]}>{statusText}</Text>
      </View>

      <View style={styles.statsGrid}>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>{t("providerTest.exitCode")}</Text>
          <Text style={[styles.statVal, { color: exitCodeColor }]}>
            {running ? "…" : result?.exit_code != null ? String(result.exit_code) : "—"}
          </Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>{t("providerTest.elapsed")}</Text>
          <Text style={[styles.statVal, { color: Color.textSecondary }]}>
            {running ? "…" : elapsed != null ? `${elapsed}s` : "—"}
          </Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>{t("providerTest.result")}</Text>
          <Text style={[styles.statVal, { color: resultColor }]}>
            {running ? "…" : result?.ok ? t("providerTest.pass") : result ? t("providerTest.fail") : "—"}
          </Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{t("providerTest.command")}</Text>
        <View style={styles.commandBox}>
          <Text style={styles.commandText} numberOfLines={3}>
            {result?.command || "—"}
          </Text>
        </View>
      </View>

      <View style={styles.outputGrid}>
        <View style={styles.outputCol}>
          <Text style={styles.sectionLabel}>{t("providerTest.stdout")}</Text>
          <ScrollView style={styles.outputBox}>
            <Text style={styles.stdoutText}>{result?.stdout || (running ? "…" : t("providerTest.empty"))}</Text>
          </ScrollView>
        </View>
        <View style={styles.outputCol}>
          <Text style={styles.sectionLabel}>{t("providerTest.stderr")}</Text>
          <ScrollView style={styles.outputBox}>
            <Text style={styles.stderrText}>{result?.stderr || (running ? "…" : t("providerTest.empty"))}</Text>
          </ScrollView>
        </View>
      </View>

      <View style={styles.footer}>
        <Pressable style={styles.closeBtn} onPress={onClose} testID="provider-test-close-button">
          <Text style={styles.closeBtnText}>{t("providerTest.close")}</Text>
        </Pressable>
        <Pressable
          style={[styles.runBtn, running && styles.runBtnDisabled]}
          onPress={runTest}
          disabled={running}
          testID="provider-test-run-again-button"
        >
          {running ? (
            <ActivityIndicator size="small" color={Color.bg} />
          ) : (
            <Text style={styles.runBtnText}>{t("providerTest.runAgain")}</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 14,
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
  statsGrid: {
    flexDirection: "row",
    gap: 8,
  },
  statBox: {
    flex: 1,
    backgroundColor: Color.bg,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.04)",
    padding: 10,
    alignItems: "center",
    gap: 4,
  },
  statLabel: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  statVal: {
    fontSize: font.lg,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
  },
  section: {
    gap: 4,
  },
  sectionLabel: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  commandBox: {
    backgroundColor: "rgba(0,0,0,0.3)",
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.04)",
    padding: 8,
    minHeight: 28,
  },
  commandText: {
    fontSize: font.xs,
    color: Color.accent,
    fontFamily: FontFamily.mono,
  },
  outputGrid: {
    flexDirection: "row",
    gap: 10,
    flex: 1,
    minHeight: 0,
  },
  outputCol: {
    flex: 1,
    minHeight: 0,
  },
  outputBox: {
    backgroundColor: "rgba(0,0,0,0.3)",
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.04)",
    padding: 10,
    maxHeight: 180,
  },
  stdoutText: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    lineHeight: 14,
  },
  stderrText: {
    fontSize: font.xs,
    color: "#F4A261",
    fontFamily: FontFamily.mono,
    lineHeight: 14,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 8,
  },
  closeBtn: {
    paddingHorizontal: 16,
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
  runBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 4,
    backgroundColor: Color.accent,
    alignItems: "center",
    minWidth: 100,
  },
  runBtnDisabled: {
    opacity: 0.6,
  },
  runBtnText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.bg,
    fontFamily: FontFamily.mono,
  },
});
