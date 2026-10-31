import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import CliToolCard from "@/components/cli/CliToolCard";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import { getCliInstallStatus, installCliTool, setupAllCliTools, setupCliTool } from "@/services/api";
import type { ToolStatus } from "@/types";

interface CliToolsModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

export default function CliToolsModal({ onClose: _onClose }: CliToolsModalProps) {
  const [tools, setTools] = useState<ToolStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [installingTool, setInstallingTool] = useState<string | null>(null);
  const [settingUpTool, setSettingUpTool] = useState<string | null>(null);
  const [settingUpAll, setSettingUpAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const fetchStatus = async () => {
    try {
      const data = await getCliInstallStatus();
      setTools(data || []);
    } catch (_err: unknown) {
      setError(t("cliTools.errors.fetch"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const load = async () => {
      try {
        const data = await getCliInstallStatus();
        setTools(data || []);
      } catch {
        setError(t("cliTools.errors.fetch"));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const handleInstall = async (toolId: string) => {
    setInstallingTool(toolId);
    setError(null);
    setStatusMessage(t("cliTools.installing", { toolId }));
    try {
      const res = await installCliTool({ tool_id: toolId });
      if (res?.ok) {
        setStatusMessage(t("cliTools.installedSuccess", { toolId }));
        await fetchStatus();
      } else {
        throw new Error((res as { error?: string })?.error || t("cliTools.errors.install", { toolId }));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("cliTools.errors.install", { toolId }));
      setStatusMessage(null);
    } finally {
      setInstallingTool(null);
    }
  };

  const handleSetup = async (toolId: string) => {
    setSettingUpTool(toolId);
    setError(null);
    setStatusMessage(t("cliTools.settingUp", { toolId }));
    try {
      const res = await setupCliTool({ tool_id: toolId });
      if (res?.success) {
        setStatusMessage(t("cliTools.setupSuccess", { toolId }));
        await fetchStatus();
      } else {
        throw new Error(res?.error || t("cliTools.errors.setup", { toolId }));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("cliTools.errors.setup", { toolId }));
      setStatusMessage(null);
    } finally {
      setSettingUpTool(null);
    }
  };

  const handleSetupAll = async () => {
    setSettingUpAll(true);
    setError(null);
    setStatusMessage(t("cliTools.settingUpAll"));
    try {
      const res = await setupAllCliTools();
      if (res?.ok) {
        setStatusMessage(t("cliTools.setupAllSuccess"));
      } else {
        const failed = (res?.results || [])
          .filter((r) => !r.success)
          .map((r) => r.name || r.tool_id)
          .join(", ");
        throw new Error(t("cliTools.errors.setupAll", { tools: failed }));
      }
      await fetchStatus();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("cliTools.errors.setupAll", { tools: "" }));
      setStatusMessage(null);
    } finally {
      setSettingUpAll(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Color.accent} />
      </View>
    );
  }

  const busy = installingTool !== null || settingUpTool !== null || settingUpAll;

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      <View style={styles.actionRow}>
        <Text style={styles.actionHint}>{t("cliTools.setupHint")}</Text>
        <Pressable
          style={({ pressed }) => [styles.setupAllBtn, pressed && { opacity: 0.8 }, settingUpAll && { opacity: 0.6 }]}
          onPress={handleSetupAll}
          disabled={busy}
          testID="cli-tools-setup-all-button"
        >
          {settingUpAll ? (
            <ActivityIndicator size="small" color={Color.bg} />
          ) : (
            <Text style={styles.setupAllBtnText}>{t("cliTools.setupAll")}</Text>
          )}
        </Pressable>
      </View>

      <View style={styles.grid}>
        {tools.map((tool) => (
          <CliToolCard
            key={tool.id}
            tool={tool}
            installing={installingTool === tool.id}
            settingUp={settingUpTool === tool.id}
            disabled={busy}
            onInstall={handleInstall}
            onSetup={handleSetup}
            showSetup
            testIDPrefix="cli-tools"
            variant="modal"
          />
        ))}
      </View>

      {statusMessage ? <Text style={styles.statusText}>{statusMessage}</Text> : null}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    padding: 4,
  },
  center: {
    padding: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingBottom: 12,
  },
  actionHint: {
    flex: 1,
    color: Color.textSecondary,
    fontSize: font.xs,
    lineHeight: 16,
  },
  setupAllBtn: {
    backgroundColor: Color.accent,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minWidth: 100,
    alignItems: "center",
    justifyContent: "center",
  },
  setupAllBtnText: {
    fontSize: font.sm,
    fontWeight: "700",
    color: Color.bg,
    fontFamily: FontFamily.mono,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    paddingBottom: 20,
  },
  statusText: {
    color: Color.accent,
    fontSize: font.base,
    textAlign: "center",
    marginTop: 10,
  },
  errorText: {
    color: Color.error,
    fontSize: font.base,
    textAlign: "center",
    marginTop: 10,
  },
});
