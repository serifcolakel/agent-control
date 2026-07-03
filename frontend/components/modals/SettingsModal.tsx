import { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { getSettings, updateSettings, setApiBaseUrl } from "@/services/api";
import { sseClient } from "@/services/sse";
import { saveItem, getItem } from "@/utils/storage";

interface Props {
  data: Record<string, unknown>;
  onClose: () => void;
}

export default function SettingsModal({ onClose }: Props) {
  const [serverUrl, setServerUrl] = useState("http://localhost:8080");
  const [pushEnabled, setPushEnabled] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Server-side settings
  const [targetRepoDir, setTargetRepoDir] = useState(".");
  const [skipPermissions, setSkipPermissions] = useState("true");

  useEffect(() => {
    async function loadSettings() {
      try {
        const storedUrl = await getItem("server_url");
        if (storedUrl) {
          setServerUrl(storedUrl);
        }
        const data = await getSettings();
        if (data && data.items) {
          const items = data.items as Record<string, string>;
          setTargetRepoDir(items.TARGET_REPO_DIR || ".");
          setSkipPermissions(items.AGENT_SKIP_PERMISSIONS || "true");
        }
      } catch (err: any) {
        console.warn("Failed to load server settings", err);
      } finally {
        setLoading(false);
      }
    }
    loadSettings();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      // 1. Save connection URL & settings locally
      await saveItem("server_url", serverUrl);
      setApiBaseUrl(serverUrl);
      sseClient.setApiBaseUrl(serverUrl);
      
      // Reconnect SSE with new URL
      sseClient.disconnect();
      sseClient.connect();

      // 2. Save server runtime settings
      await updateSettings({
        TARGET_REPO_DIR: targetRepoDir,
        AGENT_SKIP_PERMISSIONS: skipPermissions,
      });

      setSaved(true);
      setTimeout(() => {
        setSaved(false);
        onClose();
      }, 1000);
    } catch (err: any) {
      setError(err?.message || "Failed to save settings");
    } finally {
      setSaving(false);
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
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.scroll}
    >
      <Text style={styles.sectionTitle}>Connection</Text>
      <View style={styles.card}>
        <Text style={styles.label}>Server URL</Text>
        <TextInput
          style={styles.input}
          value={serverUrl}
          onChangeText={setServerUrl}
          placeholder="http://localhost:8080"
          placeholderTextColor="#8899AA"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
      </View>

      <Text style={[styles.sectionTitle, styles.sectionGap]}>
        Runtime Settings (Server)
      </Text>
      <View style={styles.card}>
        <View style={styles.field}>
          <Text style={styles.label}>Target Repo Dir</Text>
          <TextInput
            style={styles.input}
            value={targetRepoDir}
            onChangeText={setTargetRepoDir}
            placeholder="."
            placeholderTextColor="#8899AA"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
        <View style={[styles.field, { marginTop: 12 }]}>
          <Text style={styles.label}>Skip CLI Permissions Check</Text>
          <View style={styles.pickerRow}>
            {["true", "false"].map((val) => (
              <Pressable
                key={val}
                style={[
                  styles.pickerOption,
                  skipPermissions === val && styles.pickerOptionActive,
                ]}
                onPress={() => setSkipPermissions(val)}
              >
                <Text
                  style={[
                    styles.pickerText,
                    skipPermissions === val && styles.pickerTextActive,
                  ]}
                >
                  {val === "true" ? "Yes" : "No"}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>

      <Text style={[styles.sectionTitle, styles.sectionGap]}>
        Notifications (Client)
      </Text>
      <View style={styles.card}>
        <View style={styles.toggleRow}>
          <View>
            <Text style={styles.label}>Push Notifications</Text>
            <Text style={styles.hint}>
              Receive alerts for agent status changes
            </Text>
          </View>
          <Pressable
            style={[styles.toggle, pushEnabled && styles.toggleOn]}
            onPress={() => setPushEnabled((v) => !v)}
          >
            <View
              style={[styles.toggleKnob, pushEnabled && styles.toggleKnobOn]}
            />
          </Pressable>
        </View>

        <View style={styles.divider} />

        <View style={styles.toggleRow}>
          <View>
            <Text style={styles.label}>Sound</Text>
            <Text style={styles.hint}>Play sound on notifications</Text>
          </View>
          <Pressable
            style={[styles.toggle, soundEnabled && styles.toggleOn]}
            onPress={() => setSoundEnabled((v) => !v)}
          >
            <View
              style={[styles.toggleKnob, soundEnabled && styles.toggleKnobOn]}
            />
          </Pressable>
        </View>
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <Pressable
        style={({ pressed }) => [
          styles.saveBtn,
          pressed && styles.pressed,
          saving && { opacity: 0.8 },
        ]}
        onPress={handleSave}
        disabled={saving}
      >
        {saving ? (
          <ActivityIndicator color="#080F18" size="small" />
        ) : (
          <Text style={styles.saveBtnText}>
            {saved ? "Saved" : "Save Configurations"}
          </Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: {
    padding: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: {
    paddingBottom: 24,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#81ECFF",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  sectionGap: {
    marginTop: 24,
  },
  card: {
    backgroundColor: "#080F18",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: "#E8EEFC",
  },
  hint: {
    fontSize: 12,
    color: "#8899AA",
    marginTop: 2,
  },
  input: {
    backgroundColor: "#0F1A2E",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#E8EEFC",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
    marginTop: 8,
  },
  pickerRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 6,
  },
  pickerOption: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.1)",
    backgroundColor: "#0F1A2E",
    alignItems: "center",
  },
  pickerOptionActive: {
    borderColor: "#81ECFF",
    backgroundColor: "rgba(129, 236, 255, 0.08)",
  },
  pickerText: {
    fontSize: 13,
    color: "#8899AA",
    fontWeight: "500",
  },
  pickerTextActive: {
    color: "#81ECFF",
    fontWeight: "600",
  },
  saveBtn: {
    backgroundColor: "#81ECFF",
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 24,
  },
  saveBtnText: {
    color: "#080F18",
    fontSize: 14,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.7,
  },
  toggleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  toggle: {
    width: 48,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  toggleOn: {
    backgroundColor: "rgba(129, 236, 255, 0.3)",
  },
  toggleKnob: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#8899AA",
  },
  toggleKnobOn: {
    backgroundColor: "#81ECFF",
    alignSelf: "flex-end",
  },
  divider: {
    height: 1,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    marginVertical: 14,
  },
  errorText: {
    color: "#FF716C",
    fontSize: 13,
    marginTop: 12,
    textAlign: "center",
  },
});
