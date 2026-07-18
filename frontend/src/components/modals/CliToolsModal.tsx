import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import { getCliInstallStatus, installCliTool } from "@/services/api";
import type { ToolStatus } from "@/types";

interface CliToolsModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

export default function CliToolsModal({ onClose: _onClose }: CliToolsModalProps) {
  const [tools, setTools] = useState<ToolStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [installingTool, setInstallingTool] = useState<string | null>(null);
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

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Color.accent} />
      </View>
    );
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false}>
      <View style={styles.list}>
        {tools.map((tool) => {
          const isInstalling = installingTool === tool.id;
          return (
            <View key={tool.id} style={styles.card}>
              <View style={styles.row}>
                <View style={styles.info}>
                  <Text style={styles.toolName}>{tool.name}</Text>
                  <View style={[styles.badge, tool.installed ? styles.badgeInstalled : styles.badgeMissing]}>
                    <Text style={[styles.badgeText, { color: tool.installed ? Color.success : Color.error }]}>
                      {tool.installed ? t("cliTools.installed") : t("cliTools.notInstalled")}
                    </Text>
                  </View>
                </View>
                {isInstalling ? (
                  <ActivityIndicator size="small" color={Color.accent} />
                ) : !tool.installed ? (
                  <Pressable
                    style={({ pressed }) => [styles.installBtn, pressed && { opacity: 0.8 }]}
                    onPress={() => handleInstall(tool.id)}
                    disabled={installingTool !== null}
                    testID={`cli-tools-install-button-${tool.id}`}
                  >
                    <Text style={styles.installBtnText}>{t("cliTools.install")}</Text>
                  </Pressable>
                ) : (
                  <View style={styles.checkmark}>
                    <Text style={styles.checkmarkText}>✓</Text>
                  </View>
                )}
              </View>
              {tool.binary_path ? (
                <Text style={styles.pathText} numberOfLines={1}>
                  {t("cliTools.pathPrefix")}
                  {tool.binary_path}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>

      {statusMessage ? <Text style={styles.statusText}>{statusMessage}</Text> : null}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: {
    padding: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  list: {
    gap: 10,
    paddingBottom: 20,
  },
  card: {
    backgroundColor: Color.bg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.08)",
    padding: 14,
    gap: 6,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  info: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  toolName: {
    fontSize: font.md,
    fontWeight: "600",
    color: Color.text,
    fontFamily: FontFamily.mono,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  badgeInstalled: {
    backgroundColor: "rgba(16, 185, 129, 0.1)",
  },
  badgeMissing: {
    backgroundColor: "rgba(255, 113, 108, 0.1)",
  },
  badgeText: {
    fontSize: font.xs,
    fontWeight: "600",
  },
  installBtn: {
    backgroundColor: "rgba(129, 236, 255, 0.1)",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
  },
  installBtnText: {
    fontSize: font.sm,
    fontWeight: "600",
    color: Color.accent,
  },
  checkmark: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(16, 185, 129, 0.1)",
    justifyContent: "center",
    alignItems: "center",
  },
  checkmarkText: {
    fontSize: font.md,
    color: Color.success,
    fontWeight: "700",
  },
  pathText: {
    fontSize: font.mini,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    marginTop: 4,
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
