import { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
} from "react-native";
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
      const res = (await testProvider(id)) as any;
      const elapsedSec = ((Date.now() - start) / 1000).toFixed(1);
      setElapsed(parseFloat(elapsedSec));
      if (res.error) {
        setResult({
          ok: false,
          exit_code: res.exit_code ?? null,
          elapsed_s: res.elapsed_s ?? parseFloat(elapsedSec),
          command: res.command || "",
          stdout: res.stdout || "",
          stderr: res.stderr || res.error || "",
          error: res.error,
        });
      } else {
        setResult({
          ok: res.ok,
          exit_code: res.exit_code ?? null,
          elapsed_s: res.elapsed_s ?? parseFloat(elapsedSec),
          command: res.command || "",
          stdout: res.stdout || "",
          stderr: res.stderr || "",
        });
      }
    } catch (e: any) {
      setError(e?.message || "Request failed");
    } finally {
      setRunning(false);
    }
  }, []);

  useEffect(() => {
    runTest();
  }, [runTest]);

  const statusIcon = running
    ? "▶"
    : error
      ? "✖"
      : result?.ok
        ? "✔"
        : result
          ? "✖"
          : "▶";

  const statusColor = running
    ? "#81ECFF"
    : error
      ? "#FF716C"
      : result?.ok
        ? "#10B981"
        : result
          ? "#FF716C"
          : "#8899AA";

  const statusText = running
    ? "Running provider test..."
    : error
      ? `Error: ${error}`
      : result?.ok
        ? "Provider responded successfully"
        : result
          ? "Provider exited with non-zero code"
          : "Awaiting test run...";

  const exitCodeColor =
    result?.exit_code === 0
      ? "#10B981"
      : result?.exit_code != null
        ? "#FF716C"
        : "#8899AA";

  const resultColor =
    result?.ok
      ? "#10B981"
      : result
        ? "#FF716C"
        : "#8899AA";

  return (
    <View style={styles.container}>
      <Text style={styles.agentLabel}>AGENT — {agentLabel}</Text>

      <View style={styles.statusRow}>
        <Text style={[styles.statusIcon, { color: statusColor }]}>{statusIcon}</Text>
        <Text style={[styles.statusText, { color: statusColor }]}>{statusText}</Text>
      </View>

      <View style={styles.statsGrid}>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>EXIT CODE</Text>
          <Text style={[styles.statVal, { color: exitCodeColor }]}>
            {running ? "…" : result?.exit_code != null ? String(result.exit_code) : "—"}
          </Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>ELAPSED</Text>
          <Text style={[styles.statVal, { color: "#8899AA" }]}>
            {running ? "…" : elapsed != null ? `${elapsed}s` : "—"}
          </Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>RESULT</Text>
          <Text style={[styles.statVal, { color: resultColor }]}>
            {running ? "…" : result?.ok ? "PASS" : result ? "FAIL" : "—"}
          </Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>COMMAND</Text>
        <View style={styles.commandBox}>
          <Text style={styles.commandText} numberOfLines={3}>
            {result?.command || "—"}
          </Text>
        </View>
      </View>

      <View style={styles.outputGrid}>
        <View style={styles.outputCol}>
          <Text style={styles.sectionLabel}>STDOUT</Text>
          <ScrollView style={styles.outputBox}>
            <Text style={styles.stdoutText}>{result?.stdout || (running ? "…" : "(empty)")}</Text>
          </ScrollView>
        </View>
        <View style={styles.outputCol}>
          <Text style={styles.sectionLabel}>STDERR</Text>
          <ScrollView style={styles.outputBox}>
            <Text style={styles.stderrText}>{result?.stderr || (running ? "…" : "(empty)")}</Text>
          </ScrollView>
        </View>
      </View>

      <View style={styles.footer}>
        <Pressable style={styles.closeBtn} onPress={onClose}>
          <Text style={styles.closeBtnText}>CLOSE</Text>
        </Pressable>
        <Pressable
          style={[styles.runBtn, running && styles.runBtnDisabled]}
          onPress={runTest}
          disabled={running}
        >
          {running ? (
            <ActivityIndicator size="small" color="#080F18" />
          ) : (
            <Text style={styles.runBtnText}>RUN AGAIN</Text>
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
    fontSize: 11,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  statusIcon: {
    fontSize: 14,
  },
  statusText: {
    fontSize: 11,
    fontFamily: "JetBrains Mono",
    flex: 1,
  },
  statsGrid: {
    flexDirection: "row",
    gap: 8,
  },
  statBox: {
    flex: 1,
    backgroundColor: "#080F18",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.04)",
    padding: 10,
    alignItems: "center",
    gap: 4,
  },
  statLabel: {
    fontSize: 9,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  statVal: {
    fontSize: 16,
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
  },
  section: {
    gap: 4,
  },
  sectionLabel: {
    fontSize: 9,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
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
    fontSize: 9,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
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
    fontSize: 9,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
    lineHeight: 14,
  },
  stderrText: {
    fontSize: 9,
    color: "#F4A261",
    fontFamily: "JetBrains Mono",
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
    fontSize: 10,
    fontWeight: "700",
    color: "#A5ABB8",
    fontFamily: "JetBrains Mono",
  },
  runBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 4,
    backgroundColor: "#81ECFF",
    alignItems: "center",
    minWidth: 100,
  },
  runBtnDisabled: {
    opacity: 0.6,
  },
  runBtnText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#080F18",
    fontFamily: "JetBrains Mono",
  },
});
