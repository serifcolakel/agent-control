import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import { getPipelines, startPipelineRun } from "@/services/api";
import { LightningIcon } from "@/components/icons/Icons";

interface PipelinesModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

interface PipelineStep {
  agent_id: string;
  task_title: string;
  task_description: string;
  require_approval: boolean;
}

interface Pipeline {
  id: string;
  name: string;
  description: string;
  steps: PipelineStep[];
}

export default function PipelinesModal({ onClose: _onClose }: PipelinesModalProps) {
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Run trigger state
  const [runningId, setRunningId] = useState<string | null>(null);
  const [runTitle, setRunTitle] = useState(t("pipelines.defaultRunTitle"));
  const [runDesc, setRunDesc] = useState(t("pipelines.defaultRunDesc"));
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const res = await getPipelines();
        setPipelines((res as Pipeline[]) || []);
      } catch {
        setError(t("pipelines.loadError"));
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const handleTriggerRun = async (pipelineId: string) => {
    setRunningId(pipelineId);
    setSuccessMsg(null);
    try {
      const res = await startPipelineRun(pipelineId, {
        task_title: runTitle,
        task_description: runDesc,
      });
      if (res.success) {
        setSuccessMsg(t("pipelines.runStarted", { runId: res.run_id }));
      } else {
        setError(t("pipelines.runFailed"));
      }
    } catch {
      setError(t("pipelines.runError"));
    } finally {
      setRunningId(null);
    }
  };

  if (loading) {
    return (
      <View style={[styles.center, { minHeight: 300 }]}>
        <ActivityIndicator size="large" color={Color.accent} />
      </View>
    );
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
      {error && <Text style={styles.errorText}>{error}</Text>}
      {successMsg && <Text style={styles.successText}>{successMsg}</Text>}

      {pipelines.length === 0 ? (
        <View style={styles.emptyCard}>
          <LightningIcon size={40} color={Color.textSecondary} />
          <Text style={styles.emptyTitle}>{t("pipelines.emptyTitle")}</Text>
          <Text style={styles.emptyDesc}>{t("pipelines.emptyDesc")}</Text>
          <Text style={styles.emptyHint}>{t("pipelines.emptyHint")}</Text>
        </View>
      ) : (
        <>
          <Text style={styles.sectionTitle}>{t("pipelines.configurator")}</Text>

      {pipelines.map((pl) => (
        <View key={pl.id} style={styles.plCard}>
          <View style={styles.plHeader}>
            <View>
              <Text style={styles.plName}>{pl.name}</Text>
              <Text style={styles.plDesc}>{pl.description}</Text>
            </View>
            <Text style={styles.plId}>{pl.id}</Text>
          </View>

          <Text style={styles.stepTitle}>{t("pipelines.executionSteps", { count: pl.steps.length })}</Text>
          <View style={styles.stepsList}>
            {pl.steps.map((step, idx) => (
              <View key={`${step.agent_id}-${idx}`} style={styles.stepRow}>
                <View style={styles.stepNum}>
                  <Text style={styles.stepNumText}>{idx + 1}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.stepAgent}>{t("pipelines.agentLabel", { agentId: step.agent_id })}</Text>
                  <Text style={styles.stepTask}>{step.task_title}</Text>
                  {step.require_approval && <Text style={styles.approvalBadge}>{t("pipelines.requiresApproval")}</Text>}
                </View>
              </View>
            ))}
          </View>

          <View style={styles.runConfigBox}>
            <Text style={styles.runConfigTitle}>{t("pipelines.queueTask")}</Text>
            <TextInput
              style={styles.input}
              placeholder={t("pipelines.taskTitlePlaceholder")}
              placeholderTextColor="rgba(255,255,255,0.3)"
              value={runTitle}
              onChangeText={setRunTitle}
            />
            <TextInput
              style={[styles.input, { height: 60 }]}
              placeholder={t("pipelines.taskDescPlaceholder")}
              placeholderTextColor="rgba(255,255,255,0.3)"
              multiline
              value={runDesc}
              onChangeText={setRunDesc}
            />

            <Pressable
              style={({ pressed }) => [
                styles.triggerBtn,
                pressed && { opacity: 0.8 },
                runningId === pl.id && { backgroundColor: Color.textSecondary },
              ]}
              disabled={runningId === pl.id}
              onPress={() => handleTriggerRun(pl.id)}
            >
              <Text style={styles.triggerBtnText}>
                {runningId === pl.id ? t("pipelines.launching") : t("pipelines.runWorkflow")}
              </Text>
            </Pressable>
          </View>
        </View>
      ))}

        </>
      )}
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
    fontSize: font.sm,
    fontFamily: FontFamily.mono,
    marginBottom: 12,
  },
  successText: {
    color: Color.success,
    fontSize: font.sm,
    fontFamily: FontFamily.mono,
    marginBottom: 12,
  },
  sectionTitle: {
    color: Color.text,
    fontSize: font.md,
    fontWeight: "bold",
    fontFamily: FontFamily.mono,
    marginBottom: 12,
  },
  plCard: {
    backgroundColor: Color.bg,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.08)",
    marginBottom: 16,
  },
  plHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
    paddingBottom: 10,
    marginBottom: 10,
  },
  plName: {
    color: Color.accent,
    fontSize: font.base,
    fontWeight: "bold",
  },
  plDesc: {
    color: Color.textSecondary,
    fontSize: font.xs,
    marginTop: 2,
  },
  plId: {
    color: "rgba(255, 255, 255, 0.3)",
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
  },
  stepTitle: {
    color: Color.text,
    fontSize: font.sm,
    fontWeight: "600",
    marginBottom: 8,
  },
  stepsList: {
    gap: 8,
    marginBottom: 16,
  },
  stepRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.02)",
    padding: 10,
    borderRadius: 8,
    gap: 12,
  },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(129, 236, 255, 0.15)",
    justifyContent: "center",
    alignItems: "center",
  },
  stepNumText: {
    color: Color.accent,
    fontSize: font.xs,
    fontWeight: "bold",
  },
  stepAgent: {
    color: Color.text,
    fontSize: font.xs,
    fontWeight: "bold",
  },
  stepTask: {
    color: Color.textSecondary,
    fontSize: font.xs,
    marginTop: 2,
  },
  approvalBadge: {
    color: Color.warning,
    fontSize: font.mini,
    fontWeight: "bold",
    marginTop: 4,
  },
  runConfigBox: {
    backgroundColor: "rgba(255,255,255,0.03)",
    borderRadius: 8,
    padding: 12,
    gap: 8,
  },
  runConfigTitle: {
    color: Color.text,
    fontSize: font.xs,
    fontWeight: "bold",
  },
  input: {
    backgroundColor: Color.bg,
    borderColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderRadius: 6,
    color: Color.text,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: font.xs,
  },
  triggerBtn: {
    backgroundColor: Color.accent,
    borderRadius: 6,
    paddingVertical: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  triggerBtnText: {
    color: "#000",
    fontWeight: "bold",
    fontSize: font.xs,
  },
  emptyText: {
    color: Color.textSecondary,
    fontSize: font.sm,
    textAlign: "center",
    paddingVertical: 24,
  },
  emptyCard: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 40,
    paddingHorizontal: 24,
    gap: 12,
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
  emptyHint: {
    color: Color.accent,
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    textAlign: "center",
    marginTop: 4,
  },
});
