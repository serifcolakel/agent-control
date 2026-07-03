import { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
} from "react-native";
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
    } catch (err: any) {
      setError("Failed to fetch CLI tools installation status");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const handleInstall = async (toolId: string) => {
    setInstallingTool(toolId);
    setError(null);
    setStatusMessage(`Installing ${toolId}...`);
    try {
      const res = await installCliTool({ tool_id: toolId });
      if (res && res.ok) {
        setStatusMessage(`Successfully installed ${toolId}!`);
        await fetchStatus();
      } else {
        throw new Error((res as any)?.error || `Failed to install ${toolId}`);
      }
    } catch (err: any) {
      setError(err?.message || `Failed to install ${toolId}`);
      setStatusMessage(null);
    } finally {
      setInstallingTool(null);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#81ECFF" />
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
                  <View
                    style={[
                      styles.badge,
                      tool.installed ? styles.badgeInstalled : styles.badgeMissing,
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        { color: tool.installed ? "#10B981" : "#FF716C" },
                      ]}
                    >
                      {tool.installed ? "Installed" : "Not Installed"}
                    </Text>
                  </View>
                </View>
                {isInstalling ? (
                  <ActivityIndicator size="small" color="#81ECFF" />
                ) : !tool.installed ? (
                  <Pressable
                    style={({ pressed }) => [
                      styles.installBtn,
                      pressed && { opacity: 0.8 },
                    ]}
                    onPress={() => handleInstall(tool.id)}
                    disabled={installingTool !== null}
                  >
                    <Text style={styles.installBtnText}>Install</Text>
                  </Pressable>
                ) : (
                  <View style={styles.checkmark}>
                    <Text style={styles.checkmarkText}>✓</Text>
                  </View>
                )}
              </View>
              {tool.binary_path ? (
                <Text style={styles.pathText} numberOfLines={1}>
                  Path: {tool.binary_path}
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
    backgroundColor: "#080F18",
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
    fontSize: 14,
    fontWeight: "600",
    color: "#E8EEFC",
    fontFamily: "JetBrains Mono",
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
    fontSize: 10,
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
    fontSize: 12,
    fontWeight: "600",
    color: "#81ECFF",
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
    fontSize: 14,
    color: "#10B981",
    fontWeight: "700",
  },
  pathText: {
    fontSize: 11,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
    marginTop: 4,
  },
  statusText: {
    color: "#81ECFF",
    fontSize: 13,
    textAlign: "center",
    marginTop: 10,
  },
  errorText: {
    color: "#FF716C",
    fontSize: 13,
    textAlign: "center",
    marginTop: 10,
  },
});
