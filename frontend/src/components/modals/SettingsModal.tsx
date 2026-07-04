import { useState, useEffect, useCallback } from "react";
import { useUiStore } from "@/stores/uiStore";
import { ModalType } from "@/types";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  useWindowDimensions,
} from "react-native";
import {
  getSettings,
  updateSettings,
  getSecrets,
  updateSecrets,
  getCliTools,
  updateCliTools,
  getRuntimeInspector,
  testNotification,
} from "@/services/api";
import { InfoBadge } from "@/components/icons/Icons";
import type { RuntimeInspectEntry, CliTool } from "@/types";
import { Color, FontFamily, Spacing } from "@/constants/theme";
import { font } from "@/constants/typography";

interface Props {
  data: Record<string, unknown>;
  onClose: () => void;
}

interface KvRowState {
  id: string;
  key: string;
  value: string;
  locked: boolean;
}

interface CliToolState {
  id: string;
  name: string;
  defaultCommand: string;
  modelsCommand: string;
  changed: boolean;
}

let kvIdCounter = 0;
function nextKvId(): string {
  return `kv_${++kvIdCounter}`;
}

const DEFAULT_SETTINGS_KEYS = ["AGENT_SKIP_PERMISSIONS", "TARGET_REPO_DIR"];
const DEFAULT_SECRETS_KEYS = [
  "OPENROUTER_API_KEY",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_CHAT_ID",
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
];

function buildInitialKvRows(
  values: Record<string, unknown>,
  defaults: string[],
): KvRowState[] {
  const rows: KvRowState[] = [];
  for (const k of defaults) {
    rows.push({
      id: nextKvId(),
      key: k,
      value: String(values[k] ?? ""),
      locked: true,
    });
  }
  for (const [k, v] of Object.entries(values)) {
    if (!defaults.includes(k)) {
      rows.push({ id: nextKvId(), key: k, value: String(v ?? ""), locked: false });
    }
  }
  return rows;
}

function rowsToRecord(rows: KvRowState[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of rows) {
    const k = row.key.trim();
    if (k) out[k] = row.value;
  }
  return out;
}

export default function SettingsModal({ onClose }: Props) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 992;
  const openModal = useUiStore((s) => s.openModal);
  const [settingsRows, setSettingsRows] = useState<KvRowState[]>([]);
  const [secretsRows, setSecretsRows] = useState<KvRowState[]>([]);
  const [cliTools, setCliTools] = useState<CliToolState[]>([]);
  const [inspectorData, setInspectorData] = useState<RuntimeInspectEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    text: string;
    ok: boolean;
  } | null>(null);

  const showStatus = (text: string, ok: boolean) => {
    setStatusMsg({ text, ok });
    setTimeout(() => setStatusMsg(null), 3000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [settings, secrets, tools, inspector] = await Promise.all([
        getSettings().catch(() => ({ items: {} })),
        getSecrets().catch(() => ({})),
        getCliTools().catch(() => []),
        getRuntimeInspector().catch(() => []),
      ]);
      const settingsItems = (settings as any)?.items || (settings as any) || {};
      const secretsItems = (secrets as any)?.items || (secrets as any) || {};
      setSettingsRows(
        buildInitialKvRows(settingsItems, DEFAULT_SETTINGS_KEYS),
      );
      setSecretsRows(
        buildInitialKvRows(secretsItems, DEFAULT_SECRETS_KEYS),
      );
      setCliTools(
        (tools as CliTool[]).map((t) => ({
          id: t.id,
          name: t.name,
          defaultCommand: t.default_command || "",
          modelsCommand: t.models_command || "",
          changed: false,
        })),
      );
      const inspRaw = (inspector as any);
      const inspEntries: RuntimeInspectEntry[] = Array.isArray(inspRaw)
        ? inspRaw
        : inspRaw?.items
          ? inspRaw.items
          : typeof inspRaw === "object" && inspRaw !== null
            ? Object.entries(inspRaw).map(([id, val]) => ({ id, ...(val as any) } as RuntimeInspectEntry))
            : [];
      setInspectorData(inspEntries);
    } catch (err: any) {
      showStatus("Failed to load config: " + (err?.message || "unknown"), false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const updateSettingRow = (id: string, field: "key" | "value", val: string) => {
    setSettingsRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, [field]: val } : r)),
    );
  };

  const addSettingRow = () => {
    setSettingsRows((prev) => [
      ...prev,
      { id: nextKvId(), key: "", value: "", locked: false },
    ]);
  };

  const removeSettingRow = (id: string) => {
    setSettingsRows((prev) => prev.filter((r) => r.id !== id));
  };

  const updateSecretRow = (id: string, field: "key" | "value", val: string) => {
    setSecretsRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, [field]: val } : r)),
    );
  };

  const addSecretRow = () => {
    setSecretsRows((prev) => [
      ...prev,
      { id: nextKvId(), key: "", value: "", locked: false },
    ]);
  };

  const removeSecretRow = (id: string) => {
    setSecretsRows((prev) => prev.filter((r) => r.id !== id));
  };

  const updateCliToolCommand = (id: string, field: "defaultCommand" | "modelsCommand", val: string) => {
    setCliTools((prev) =>
      prev.map((t) =>
        t.id === id ? { ...t, [field]: val, changed: true } : t,
      ),
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const settingsObj = rowsToRecord(settingsRows);
      const secretsObj = rowsToRecord(secretsRows);
      await updateSettings({ items: settingsObj });
      await updateSecrets(secretsObj);
      const changedTools = cliTools.filter((t) => t.changed);
      if (changedTools.length > 0) {
        await updateCliTools({
          items: changedTools.map((t) => ({
            id: t.id,
            default_command: t.defaultCommand,
            models_command: t.modelsCommand,
          })),
        });
      }
      await loadAll();
      showStatus("Runtime config saved", true);
    } catch (err: any) {
      showStatus("Save error: " + (err?.message || "unknown"), false);
    } finally {
      setSaving(false);
    }
  };

  const handleTestNotify = async () => {
    try {
      const res = await testNotification();
      showStatus(
        (res as any)?.ok ? "Notification sent" : "Notification error",
        (res as any)?.ok ?? false,
      );
    } catch (err: any) {
      showStatus("Notification error: " + (err?.message || "unknown"), false);
    }
  };

  const handleOpenInspector = () => {
    openModal(ModalType.RuntimeInspector);
  };

  const maskSecret = (val: unknown): string => {
    const s = String(val ?? "");
    if (!s || s.length < 4) return s;
    return s.slice(0, 2) + "*".repeat(s.length - 3) + s.slice(-1);
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Color.accent} />
        <Text style={styles.loadingText}>Loading configuration...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={[styles.grid, !isDesktop && styles.gridMobile]}>
        {/* ─── Left Column ─── */}
        <ScrollView
          style={[
            styles.col,
            !isDesktop && {
              borderRightWidth: 0,
              borderBottomWidth: 1,
              borderBottomColor: "rgba(255, 255, 255, 0.05)",
            },
          ]}
          contentContainerStyle={{ paddingBottom: 24 }}
          showsVerticalScrollIndicator={false}
        >
          {/* Runtime Settings */}
          <View style={styles.labelRow}>
            <Text style={styles.label}>Runtime Settings</Text>
            <InfoBadge size={10} />
          </View>
          <View style={styles.desc}>
            <Text style={styles.descText}>Only the following core settings are used internally by the system:</Text>
            <Text style={styles.descListItem}>
              • <Text style={styles.descCode}>TARGET_REPO_DIR</Text>: Determines the working directory for agents.
            </Text>
            <Text style={styles.descListItem}>
              • <Text style={styles.descCode}>TELEGRAM_*</Text>: Used for sending status notifications to Telegram.
            </Text>
            <Text style={styles.descListItem}>
              • <Text style={styles.descCode}>OPENROUTER_API_KEY</Text>: Used by the Prompt Editor to improve prompts via AI.
            </Text>
            <Text style={styles.descListItem}>
              • <Text style={styles.descCode}>AGENT_SKIP_PERMISSIONS</Text>: System flag for CLI permission bypasses.
            </Text>
            <Text style={styles.descText}>
              All other keys added here are strictly used for overriding {'{{X_KEY}}'} template variables in your prompts.
              <Text style={{ fontWeight: "700" }}> Note:</Text> No application-level integration is required or provided for external tools like Linear or GitHub. Your selected CLI agents must handle their own authentication and integration; these settings simply inject the plain text values into the prompt sent to the CLI.
            </Text>
          </View>
          <ScrollView style={styles.kvList} nestedScrollEnabled={true}>
            {settingsRows.map((row) => (
              <View key={row.id} style={styles.kvRow}>
                <TextInput
                  style={[styles.kvKey, row.locked && styles.kvKeyLocked]}
                  value={row.key}
                  onChangeText={(v) => updateSettingRow(row.id, "key", v)}
                  editable={!row.locked}
                  placeholder="KEY"
                  placeholderTextColor="#3A4A5A"
                  autoCapitalize="characters"
                />
                <TextInput
                  style={styles.kvValue}
                  value={row.value}
                  onChangeText={(v) => updateSettingRow(row.id, "value", v)}
                  placeholder="VALUE"
                  placeholderTextColor="#3A4A5A"
                />
                <Pressable
                  style={[styles.kvDel, row.locked && { opacity: 0.5 }]}
                  onPress={() => !row.locked && removeSettingRow(row.id)}
                  disabled={row.locked}
                >
                  <Text style={styles.kvDelText}>
                    {row.locked ? "LOCK" : "DEL"}
                  </Text>
                </Pressable>
              </View>
            ))}
          </ScrollView>
          <Pressable style={styles.addBtn} onPress={addSettingRow}>
            <Text style={styles.addBtnIcon}>+</Text>
            <Text style={styles.addBtnText}>ADD SETTING</Text>
          </Pressable>

          {/* Secrets */}
          <View style={[styles.labelRow, { marginTop: 12 }]}>
            <Text style={styles.label}>Secrets</Text>
            <InfoBadge size={10} />
          </View>
          <ScrollView style={styles.kvList} nestedScrollEnabled={true}>
            {secretsRows.map((row) => (
              <View key={row.id} style={styles.kvRow}>
                <TextInput
                  style={[styles.kvKey, row.locked && styles.kvKeyLocked]}
                  value={row.key}
                  onChangeText={(v) => updateSecretRow(row.id, "key", v)}
                  editable={!row.locked}
                  placeholder="KEY"
                  placeholderTextColor="#3A4A5A"
                  autoCapitalize="characters"
                />
                <TextInput
                  style={styles.kvValue}
                  value={row.value ? maskSecret(row.value) : row.value}
                  onChangeText={(v) => updateSecretRow(row.id, "value", v)}
                  placeholder="VALUE"
                  placeholderTextColor="#3A4A5A"
                />
                <Pressable
                  style={[styles.kvDel, row.locked && { opacity: 0.5 }]}
                  onPress={() => !row.locked && removeSecretRow(row.id)}
                  disabled={row.locked}
                >
                  <Text style={styles.kvDelText}>
                    {row.locked ? "LOCK" : "DEL"}
                  </Text>
                </Pressable>
              </View>
            ))}
          </ScrollView>
          <Pressable style={styles.addBtn} onPress={addSecretRow}>
            <Text style={styles.addBtnIcon}>+</Text>
            <Text style={styles.addBtnText}>ADD SECRET</Text>
          </Pressable>

          {/* CLI Tools Configuration */}
          <Text style={[styles.label, { marginTop: 12 }]}>
            CLI Tools Configuration
          </Text>
          <ScrollView style={styles.cliToolsBox} nestedScrollEnabled={true}>
            {cliTools.map((tool) => (
              <View key={tool.id} style={styles.cliToolRow}>
                <Text style={styles.cliToolName}>{tool.name}</Text>
                <Text style={styles.cliFieldLabel}>Default Command:</Text>
                <TextInput
                  style={styles.cliInput}
                  value={tool.defaultCommand}
                  onChangeText={(v) =>
                    updateCliToolCommand(tool.id, "defaultCommand", v)
                  }
                  placeholder="cat {prompt_file} | ..."
                  placeholderTextColor="#3A4A5A"
                />
                <Text style={styles.cliFieldLabel}>Models Command:</Text>
                <TextInput
                  style={styles.cliInput}
                  value={tool.modelsCommand}
                  onChangeText={(v) =>
                    updateCliToolCommand(tool.id, "modelsCommand", v)
                  }
                  placeholder="e.g. claude models"
                  placeholderTextColor="#3A4A5A"
                />
              </View>
            ))}
          </ScrollView>

          {/* Action buttons */}
          {statusMsg && (
            <Text
              style={[
                styles.statusText,
                statusMsg.ok ? styles.statusOk : styles.statusErr,
              ]}
            >
              {statusMsg.text}
            </Text>
          )}
          <View style={styles.actions}>
            <Pressable
              style={[styles.actionBtn, styles.actionSecondary]}
              onPress={loadAll}
            >
              <Text style={styles.actionBtnText}>LOAD</Text>
            </Pressable>
            <Pressable
              style={[styles.actionBtn, styles.actionPrimary]}
              onPress={handleSave}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator size="small" color={Color.bg} />
              ) : (
                <Text style={styles.actionPrimaryText}>SAVE</Text>
              )}
            </Pressable>
            <Pressable
              style={[styles.actionBtn, styles.actionGhost]}
              onPress={handleTestNotify}
            >
              <Text style={styles.actionGhostText}>TEST NOTIFY</Text>
            </Pressable>
          </View>
        </ScrollView>

        {/* ─── Right Column ─── */}
        <View style={[styles.col, styles.colRight, !isDesktop && { borderLeftWidth: 0 }]}>
          <View style={styles.labelRow}>
            <Text style={styles.label}>Runtime Inspector</Text>
            <InfoBadge size={10} />
          </View>
          <View style={styles.actions}>
            <Pressable
              style={[styles.actionBtn, styles.actionGhost]}
              onPress={handleOpenInspector}
            >
              <Text style={styles.actionGhostText}>OPEN INSPECTOR</Text>
            </Pressable>
            <Pressable
              style={[styles.actionBtn, styles.actionSecondary]}
              onPress={loadAll}
            >
              <Text style={styles.actionBtnText}>REFRESH</Text>
            </Pressable>
          </View>
          <ScrollView style={styles.inspectorBox}>
            {inspectorData.length === 0 ? (
              <Text style={styles.inspectorEmpty}>No data</Text>
            ) : (
              inspectorData.map((entry) => (
                <View key={entry.id} style={styles.inspectorEntry}>
                  <View style={styles.inspectorHeadRow}>
                    <Text style={styles.inspectorName}>{entry.id}</Text>
                    <Text
                      style={[
                        styles.inspectorDbStatus,
                        entry.db?.exists
                          ? styles.inspectorDbOk
                          : styles.inspectorDbErr,
                      ]}
                    >
                      {entry.db?.exists ? "DB OK" : "DB MISSING"}
                    </Text>
                  </View>
                  <Text style={styles.inspectorPath}>
                    DB: {entry.db_path || "-"}
                  </Text>
                  <Text style={styles.inspectorPath}>
                    LOCK: {entry.lock_path || "-"}
                  </Text>
                  {entry.db?.tables && (
                    <View style={styles.inspectorTableRow}>
                      {Object.entries(entry.db.tables).map(([tbl, cnt]) => (
                        <Text key={tbl} style={styles.inspectorTableItem}>
                          {tbl}: {cnt ?? 0}
                        </Text>
                      ))}
                    </View>
                  )}
                  {entry.db?.last_events && entry.db.last_events.length > 0 && (
                    <>
                      <Text style={styles.inspectorSubLabel}>Last Events</Text>
                      {entry.db.last_events.slice(0, 8).map((ev, i) => (
                        <Text key={i} style={styles.inspectorEvent}>
                          [{ev.created_at?.slice(11, 19) || "??"}]{" "}
                          {ev.event_type} · {ev.task_title || ev.task_identifier}
                        </Text>
                      ))}
                    </>
                  )}
                  <Text style={styles.inspectorSubLabel}>Lock Content</Text>
                  <Text style={styles.inspectorLockContent}>
                    {entry.lock?.exists
                      ? entry.lock.content || "(empty)"
                      : "No lock file"}
                  </Text>
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 40,
  },
  loadingText: {
    marginTop: 12,
    fontSize: font.sm,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
  },
  container: {
    flex: 1,
  },
  grid: {
    flex: 1,
    flexDirection: "row",
    minHeight: 0,
  },
  gridMobile: {
    flexDirection: "column",
  },
  col: {
    flex: 1,
    padding: 14,
    borderRightWidth: 1,
    borderRightColor: "rgba(255, 255, 255, 0.05)",
  },
  colRight: {
    borderRightWidth: 0,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 5,
  },
  label: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    textTransform: "uppercase",
    letterSpacing: 1.2,
  },
  desc: {
    marginBottom: 8,
  },
  descText: {
    fontSize: 9.5,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    lineHeight: 14,
    marginBottom: 4,
  },
  descListItem: {
    fontSize: 9.5,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    lineHeight: 14,
    marginBottom: 3,
    paddingLeft: 8,
  },
  descCode: {
    fontFamily: FontFamily.mono,
    color: Color.accent,
    fontSize: 9.5,
  },
  kvList: {
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.14)",
    padding: 8,
    backgroundColor: Color.input,
    maxHeight: 200,
    overflow: "hidden",
  },
  kvRow: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 6,
  },
  kvKey: {
    flex: 2,
    backgroundColor: Color.cardAlt,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
    color: Color.text,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
  },
  kvKeyLocked: {
    opacity: 0.75,
  },
  kvValue: {
    flex: 3,
    backgroundColor: Color.cardAlt,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
    color: Color.text,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
  },
  kvDel: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    justifyContent: "center",
    alignItems: "center",
  },
  kvDelText: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    marginTop: 4,
  },
  addBtnIcon: {
    fontSize: font.md,
    color: Color.accent,
    fontFamily: FontFamily.mono,
    lineHeight: 14,
  },
  addBtnText: {
    fontSize: font.xs,
    color: Color.accent,
    fontWeight: "700",
    letterSpacing: 0.8,
    fontFamily: FontFamily.sans,
  },
  cliToolsBox: {
    backgroundColor: Color.input,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.05)",
    padding: 8,
    maxHeight: 180,
    overflow: "hidden",
  },
  cliToolRow: {
    marginBottom: 10,
  },
  cliToolName: {
    fontSize: font.mini,
    fontWeight: "600",
    color: Color.text,
    marginBottom: 3,
  },
  cliFieldLabel: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    marginBottom: 2,
  },
  cliInput: {
    backgroundColor: Color.cardAlt,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
    color: Color.text,
    paddingHorizontal: 8,
    paddingVertical: 5,
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    marginBottom: 4,
  },
  statusText: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    marginBottom: 6,
  },
  statusOk: {
    color: Color.success,
  },
  statusErr: {
    color: Color.error,
  },
  actions: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
    marginTop: 8,
  },
  actionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
  },
  actionSecondary: {
    borderColor: "rgba(255, 255, 255, 0.1)",
    backgroundColor: "transparent",
  },
  actionPrimary: {
    borderColor: Color.accent,
    backgroundColor: Color.accent,
  },
  actionGhost: {
    borderColor: "rgba(129, 236, 255, 0.15)",
    backgroundColor: "transparent",
  },
  actionBtnText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.textTertiary,
    letterSpacing: 1,
    fontFamily: FontFamily.sans,
  },
  actionPrimaryText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.bg,
    letterSpacing: 1,
    fontFamily: FontFamily.sans,
  },
  actionGhostText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.accent,
    letterSpacing: 1,
    fontFamily: FontFamily.sans,
  },
  inspectorBox: {
    backgroundColor: Color.input,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    padding: 10,
    maxHeight: 500,
    marginTop: 8,
  },
  inspectorEmpty: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
  },
  inspectorEntry: {
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.04)",
    paddingBottom: 10,
  },
  inspectorHeadRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  inspectorName: {
    fontSize: font.mini,
    fontWeight: "700",
    color: Color.text,
    fontFamily: FontFamily.mono,
  },
  inspectorDbStatus: {
    fontSize: font.xs,
    fontWeight: "600",
    fontFamily: FontFamily.mono,
  },
  inspectorDbOk: {
    color: Color.success,
  },
  inspectorDbErr: {
    color: Color.error,
  },
  inspectorPath: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    marginBottom: 1,
  },
  inspectorTableRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
    marginBottom: 4,
  },
  inspectorTableItem: {
    fontSize: font.xs,
    color: Color.accent,
    fontFamily: FontFamily.mono,
  },
  inspectorSubLabel: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    marginTop: 4,
    marginBottom: 2,
  },
  inspectorEvent: {
    fontSize: 8.5,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    lineHeight: 14,
  },
  inspectorLockContent: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
  },
});
