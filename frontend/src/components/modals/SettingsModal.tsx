import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { InfoBadge } from "@/components/icons/Icons";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import {
  getCliTools,
  getRuntimeInspector,
  getSecrets,
  getSettings,
  setApiBaseUrl,
  testNotification,
  updateCliTools,
  updateSecrets,
  updateSettings,
} from "@/services/api";
import { sseClient } from "@/services/sse";
import { useUiStore } from "@/stores/uiStore";
import type { CliTool, RuntimeInspectEntry } from "@/types";
import { ModalType } from "@/types";
import { getItem, saveItem } from "@/utils/storage";
import InfoBanner from "../shared/InfoBanner";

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

function buildInitialKvRows(values: Record<string, unknown>, defaults: string[]): KvRowState[] {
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

export default function SettingsModal({ onClose: _onClose }: Props) {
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

  const [clientServerUrl, setClientServerUrl] = useState("");
  const [clientSecretKey, setClientSecretKey] = useState("");

  useEffect(() => {
    async function loadLocalSettings() {
      const url = await getItem("server_url");
      setClientServerUrl(url || "http://localhost:8080");
      const secret = await getItem("server_secret_key");
      setClientSecretKey(secret || "");
    }
    loadLocalSettings();
  }, []);

  const handleUpdateConnection = async () => {
    try {
      await saveItem("server_url", clientServerUrl);
      await saveItem("server_secret_key", clientSecretKey);
      setApiBaseUrl(clientServerUrl);
      sseClient.setApiBaseUrl(clientServerUrl);
      showStatus(t("settings.connection.saved"), true);
      loadAll();
    } catch (e) {
      showStatus(t("settings.connection.failedToSave", { error: String(e) }), false);
    }
  };

  const showStatus = useCallback((text: string, ok: boolean) => {
    setStatusMsg({ text, ok });
    setTimeout(() => setStatusMsg(null), 3000);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [settings, secrets, tools, inspector] = await Promise.all([
        getSettings().catch(() => ({ items: {} })),
        getSecrets().catch(() => ({})),
        getCliTools().catch(() => []),
        getRuntimeInspector().catch(() => []),
      ]);
      const settingsItems = (settings as { items?: Record<string, unknown> })?.items || settings || {};
      const secretsItems = secrets || {};
      setSettingsRows(buildInitialKvRows(settingsItems, DEFAULT_SETTINGS_KEYS));
      setSecretsRows(buildInitialKvRows(secretsItems, DEFAULT_SECRETS_KEYS));
      setCliTools(
        (tools as CliTool[]).map((t) => ({
          id: t.id,
          name: t.name,
          defaultCommand: t.default_command || "",
          modelsCommand: t.models_command || "",
          changed: false,
        })),
      );
      const inspEntries: RuntimeInspectEntry[] = Array.isArray(inspector)
        ? inspector
        : (inspector as { items?: RuntimeInspectEntry[] })?.items
          ? (inspector as { items: RuntimeInspectEntry[] }).items
          : typeof inspector === "object" && inspector !== null
            ? Object.entries(inspector).map(([id, val]) => ({ id, ...(val as object) }) as RuntimeInspectEntry)
            : [];
      setInspectorData(inspEntries);
    } catch (err: unknown) {
      showStatus(
        t("settings.statusMessages.loadError", { error: err instanceof Error ? err.message : "unknown" }),
        false,
      );
    } finally {
      setLoading(false);
    }
  }, [showStatus]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const updateSettingRow = (id: string, field: "key" | "value", val: string) => {
    setSettingsRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: val } : r)));
  };

  const addSettingRow = () => {
    setSettingsRows((prev) => [...prev, { id: nextKvId(), key: "", value: "", locked: false }]);
  };

  const removeSettingRow = (id: string) => {
    setSettingsRows((prev) => prev.filter((r) => r.id !== id));
  };

  const updateSecretRow = (id: string, field: "key" | "value", val: string) => {
    setSecretsRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: val } : r)));
  };

  const addSecretRow = () => {
    setSecretsRows((prev) => [...prev, { id: nextKvId(), key: "", value: "", locked: false }]);
  };

  const removeSecretRow = (id: string) => {
    setSecretsRows((prev) => prev.filter((r) => r.id !== id));
  };

  const updateCliToolCommand = (id: string, field: "defaultCommand" | "modelsCommand", val: string) => {
    setCliTools((prev) => prev.map((t) => (t.id === id ? { ...t, [field]: val, changed: true } : t)));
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
      showStatus(t("settings.actions.runtimeConfigSaved"), true);
    } catch (err: unknown) {
      showStatus(
        t("settings.statusMessages.saveError", { error: err instanceof Error ? err.message : "unknown" }),
        false,
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTestNotify = async () => {
    try {
      const res = await testNotification();
      showStatus(
        (res as { ok?: boolean })?.ok
          ? t("settings.actions.notificationSent")
          : t("settings.actions.notificationError"),
        (res as { ok?: boolean })?.ok ?? false,
      );
    } catch (err: unknown) {
      showStatus(
        t("settings.statusMessages.notificationError", { error: err instanceof Error ? err.message : "unknown" }),
        false,
      );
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
        <Text style={styles.loadingText}>{t("settings.loading")}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <InfoBanner title={t("infoBanners.configuration.title")} desc={t("infoBanners.configuration.desc")} />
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
          {/* Connection Settings */}
          <View style={styles.labelRow}>
            <Text style={styles.label}>{t("settings.connection.title")}</Text>
            <InfoBadge size={10} />
          </View>
          <View style={styles.desc}>
            <Text style={styles.descText}>{t("settings.connection.description")}</Text>
          </View>
          <View style={{ marginBottom: 16 }}>
            <Text style={styles.cliFieldLabel}>{t("settings.connection.serverUrlLabel")}</Text>
            <TextInput
              style={styles.cliInput}
              value={clientServerUrl}
              onChangeText={setClientServerUrl}
              placeholder={t("settings.connection.serverUrlPlaceholder")}
              placeholderTextColor="#3A4A5A"
              autoCapitalize="none"
              autoCorrect={false}
              testID="settings-server-url-input"
            />
            <Text style={[styles.cliFieldLabel, { marginTop: 8 }]}>{t("settings.connection.secretKeyLabel")}</Text>
            <TextInput
              style={styles.cliInput}
              value={clientSecretKey}
              onChangeText={setClientSecretKey}
              placeholder={t("settings.connection.secretKeyPlaceholder")}
              placeholderTextColor="#3A4A5A"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              testID="settings-secret-key-input"
            />
            <Pressable
              style={[
                styles.actionBtn,
                styles.actionPrimary,
                { marginTop: 12, alignItems: "center", justifyContent: "center" },
              ]}
              onPress={handleUpdateConnection}
              testID="settings-update-connection-button"
            >
              <Text style={styles.actionPrimaryText}>{t("settings.connection.updateButton")}</Text>
            </Pressable>
          </View>

          <View style={{ height: 1, backgroundColor: "rgba(255, 255, 255, 0.08)", marginVertical: 16 }} />

          {/* Runtime Settings */}
          <View style={styles.labelRow}>
            <Text style={styles.label}>{t("settings.runtime.title")}</Text>
            <InfoBadge size={10} />
          </View>
          <View style={styles.desc}>
            <Text style={styles.descText}>{t("settings.runtime.descIntro")}</Text>
            <Text style={styles.descListItem}>
              • <Text style={styles.descCode}>TARGET_REPO_DIR</Text>: {t("settings.runtime.targetRepoDesc")}
            </Text>
            <Text style={styles.descListItem}>
              • <Text style={styles.descCode}>TELEGRAM_*</Text>: {t("settings.runtime.telegramDesc")}
            </Text>
            <Text style={styles.descListItem}>
              • <Text style={styles.descCode}>OPENROUTER_API_KEY</Text>: {t("settings.runtime.openrouterDesc")}
            </Text>
            <Text style={styles.descListItem}>
              • <Text style={styles.descCode}>AGENT_SKIP_PERMISSIONS</Text>: {t("settings.runtime.agentSkipDesc")}
            </Text>
            <Text style={styles.descText}>
              {t("settings.runtime.extraDesc")}
              <Text style={{ fontWeight: "700" }}> {t("settings.runtime.extraDescNote")}</Text>
              {t("settings.runtime.extraDescCont")}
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
                  placeholder={t("settings.runtime.keyPlaceholder")}
                  placeholderTextColor="#3A4A5A"
                  autoCapitalize="characters"
                  testID={`settings-runtime-key-input-${row.key || row.id}`}
                />
                <TextInput
                  style={styles.kvValue}
                  value={row.value}
                  onChangeText={(v) => updateSettingRow(row.id, "value", v)}
                  placeholder={t("settings.runtime.valuePlaceholder")}
                  placeholderTextColor="#3A4A5A"
                  testID={`settings-runtime-value-input-${row.key || row.id}`}
                />
                <Pressable
                  style={[styles.kvDel, row.locked && { opacity: 0.5 }]}
                  onPress={() => !row.locked && removeSettingRow(row.id)}
                  disabled={row.locked}
                  testID={`settings-runtime-delete-button-${row.key || row.id}`}
                >
                  <Text style={styles.kvDelText}>
                    {row.locked ? t("settings.runtime.lockedLabel") : t("settings.runtime.delLabel")}
                  </Text>
                </Pressable>
              </View>
            ))}
          </ScrollView>
          <Pressable style={styles.addBtn} onPress={addSettingRow} testID="settings-add-setting-button">
            <Text style={styles.addBtnIcon}>+</Text>
            <Text style={styles.addBtnText}>{t("settings.runtime.addButton")}</Text>
          </Pressable>

          {/* Secrets */}
          <View style={[styles.labelRow, { marginTop: 12 }]}>
            <Text style={styles.label}>{t("settings.secrets.title")}</Text>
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
                  placeholder={t("settings.secrets.keyPlaceholder")}
                  placeholderTextColor="#3A4A5A"
                  autoCapitalize="characters"
                  testID={`settings-secrets-key-input-${row.key || row.id}`}
                />
                <TextInput
                  style={styles.kvValue}
                  value={row.value ? maskSecret(row.value) : row.value}
                  onChangeText={(v) => updateSecretRow(row.id, "value", v)}
                  placeholder={t("settings.secrets.valuePlaceholder")}
                  placeholderTextColor="#3A4A5A"
                  testID={`settings-secrets-value-input-${row.key || row.id}`}
                />
                <Pressable
                  style={[styles.kvDel, row.locked && { opacity: 0.5 }]}
                  onPress={() => !row.locked && removeSecretRow(row.id)}
                  disabled={row.locked}
                  testID={`settings-secrets-delete-button-${row.key || row.id}`}
                >
                  <Text style={styles.kvDelText}>
                    {row.locked ? t("settings.secrets.lockedLabel") : t("settings.secrets.delLabel")}
                  </Text>
                </Pressable>
              </View>
            ))}
          </ScrollView>
          <Pressable style={styles.addBtn} onPress={addSecretRow} testID="settings-add-secret-button">
            <Text style={styles.addBtnIcon}>+</Text>
            <Text style={styles.addBtnText}>{t("settings.secrets.addButton")}</Text>
          </Pressable>

          {/* CLI Tools Configuration */}
          <Text style={[styles.label, { marginTop: 12 }]}>{t("settings.cliTools.title")}</Text>
          <ScrollView style={styles.cliToolsBox} nestedScrollEnabled={true}>
            {cliTools.map((tool) => (
              <View key={tool.id} style={styles.cliToolRow}>
                <Text style={styles.cliToolName}>{tool.name}</Text>
                <Text style={styles.cliFieldLabel}>{t("settings.cliTools.defaultCommandLabel")}</Text>
                <TextInput
                  style={styles.cliInput}
                  value={tool.defaultCommand}
                  onChangeText={(v) => updateCliToolCommand(tool.id, "defaultCommand", v)}
                  placeholder={t("settings.cliTools.defaultCommandPlaceholder")}
                  placeholderTextColor="#3A4A5A"
                  testID={`settings-cli-tool-default-command-input-${tool.id}`}
                />
                <Text style={styles.cliFieldLabel}>{t("settings.cliTools.modelsCommandLabel")}</Text>
                <TextInput
                  style={styles.cliInput}
                  value={tool.modelsCommand}
                  onChangeText={(v) => updateCliToolCommand(tool.id, "modelsCommand", v)}
                  placeholder={t("settings.cliTools.modelsCommandPlaceholder")}
                  placeholderTextColor="#3A4A5A"
                  testID={`settings-cli-tool-models-command-input-${tool.id}`}
                />
              </View>
            ))}
          </ScrollView>

          {/* Action buttons */}
          {statusMsg && (
            <Text style={[styles.statusText, statusMsg.ok ? styles.statusOk : styles.statusErr]}>{statusMsg.text}</Text>
          )}
          <View style={styles.actions}>
            <Pressable
              style={[styles.actionBtn, styles.actionSecondary]}
              onPress={loadAll}
              testID="settings-load-button"
            >
              <Text style={styles.actionBtnText}>{t("settings.actions.load")}</Text>
            </Pressable>
            <Pressable
              style={[styles.actionBtn, styles.actionPrimary]}
              onPress={handleSave}
              disabled={saving}
              testID="settings-save-button"
            >
              {saving ? (
                <ActivityIndicator size="small" color={Color.bg} />
              ) : (
                <Text style={styles.actionPrimaryText}>{t("settings.actions.save")}</Text>
              )}
            </Pressable>
            <Pressable
              style={[styles.actionBtn, styles.actionGhost]}
              onPress={handleTestNotify}
              testID="settings-test-notify-button"
            >
              <Text style={styles.actionGhostText}>{t("settings.actions.testNotify")}</Text>
            </Pressable>
          </View>
        </ScrollView>

        {/* ─── Right Column ─── */}
        <View style={[styles.col, styles.colRight, !isDesktop && { borderLeftWidth: 0 }]}>
          <View style={styles.labelRow}>
            <Text style={styles.label}>{t("settings.inspector.title")}</Text>
            <InfoBadge size={10} />
          </View>
          <View style={styles.actions}>
            <Pressable
              style={[styles.actionBtn, styles.actionGhost]}
              onPress={handleOpenInspector}
              testID="settings-open-inspector-button"
            >
              <Text style={styles.actionGhostText}>{t("settings.actions.openInspector")}</Text>
            </Pressable>
            <Pressable
              style={[styles.actionBtn, styles.actionSecondary]}
              onPress={loadAll}
              testID="settings-refresh-inspector-button"
            >
              <Text style={styles.actionBtnText}>{t("settings.actions.refresh")}</Text>
            </Pressable>
          </View>
          <ScrollView style={styles.inspectorBox}>
            {inspectorData.length === 0 ? (
              <Text style={styles.inspectorEmpty}>{t("settings.inspector.noData")}</Text>
            ) : (
              inspectorData.map((entry) => (
                <View key={entry.id} style={styles.inspectorEntry}>
                  <View style={styles.inspectorHeadRow}>
                    <Text style={styles.inspectorName}>{entry.id}</Text>
                    <Text
                      style={[
                        styles.inspectorDbStatus,
                        entry.db?.exists ? styles.inspectorDbOk : styles.inspectorDbErr,
                      ]}
                    >
                      {entry.db?.exists ? t("settings.inspector.dbOk") : t("settings.inspector.dbMissing")}
                    </Text>
                  </View>
                  <Text style={styles.inspectorPath}>
                    {t("settings.inspector.dbLabel", { path: entry.db_path || "-" })}
                  </Text>
                  <Text style={styles.inspectorPath}>
                    {t("settings.inspector.lockLabel", { path: entry.lock_path || "-" })}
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
                      <Text style={styles.inspectorSubLabel}>{t("settings.inspector.lastEvents")}</Text>
                      {entry.db.last_events.slice(0, 8).map((ev, i) => (
                        <Text key={`${entry.id}-${i}`} style={styles.inspectorEvent}>
                          [{ev.created_at?.slice(11, 19) || "??"}] {ev.event_type} ·{" "}
                          {ev.task_title || ev.task_identifier}
                        </Text>
                      ))}
                    </>
                  )}
                  <Text style={styles.inspectorSubLabel}>{t("settings.inspector.lockContent")}</Text>
                  <Text style={styles.inspectorLockContent}>
                    {entry.lock?.exists
                      ? entry.lock.content || t("settings.inspector.lockEmpty")
                      : t("settings.inspector.noLockFile")}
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
