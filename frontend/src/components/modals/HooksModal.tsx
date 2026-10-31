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
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import { createHook, deleteHook, getHooks, updateHook } from "@/services/api";
import { useAgentStore } from "@/stores/agentStore";
import type { Hook } from "@/types";
import InfoBanner from "../shared/InfoBanner";

interface Props {
  data: Record<string, unknown>;
  onClose: () => void;
}

const TRIGGERS = ["pre", "post", "error", "watch"] as const;
const HOOK_TYPES = ["command", "webhook"] as const;

interface HookTemplate {
  id: string;
  titleKey: string;
  descKey: string;
  trigger: "pre" | "post" | "error" | "watch";
  hookType: "command" | "webhook";
  command: string;
  timeout: number;
}

const HOOK_TEMPLATES: HookTemplate[] = [
  {
    id: "githubIssueByLabel",
    titleKey: "hooks.templates.githubIssueByLabel.title",
    descKey: "hooks.templates.githubIssueByLabel.desc",
    trigger: "pre",
    hookType: "command",
    timeout: 30,
    command: `gh issue list --label "agent-ready" --state open --limit 5 --json number,title,url --jq '.[] | "\\(.number)\\t\\(.title)\\t\\(.url)"'`,
  },
  {
    id: "githubCommentResult",
    titleKey: "hooks.templates.githubCommentResult.title",
    descKey: "hooks.templates.githubCommentResult.desc",
    trigger: "post",
    hookType: "command",
    timeout: 30,
    command: `TASK=$(printf '%s' "$SUPERVISOR_HOOK_CONTEXT_JSON" | jq -r '.task_identifier'); STATUS=$(printf '%s' "$SUPERVISOR_HOOK_CONTEXT_JSON" | jq -r '.result_status'); gh issue comment "$TASK" --body "Agent finished: $STATUS"`,
  },
  {
    id: "githubMoveLabel",
    titleKey: "hooks.templates.githubMoveLabel.title",
    descKey: "hooks.templates.githubMoveLabel.desc",
    trigger: "post",
    hookType: "command",
    timeout: 30,
    command: `TASK=$(printf '%s' "$SUPERVISOR_HOOK_CONTEXT_JSON" | jq -r '.task_identifier'); gh issue edit "$TASK" --add-label "agent-done" --remove-label "agent-ready"`,
  },
  {
    id: "gitlabIssueByLabel",
    titleKey: "hooks.templates.gitlabIssueByLabel.title",
    descKey: "hooks.templates.gitlabIssueByLabel.desc",
    trigger: "pre",
    hookType: "command",
    timeout: 30,
    command: `glab issue list --label "agent-ready" --per-page 5`,
  },
  {
    id: "memoryReindex",
    titleKey: "hooks.templates.memoryReindex.title",
    descKey: "hooks.templates.memoryReindex.desc",
    trigger: "post",
    hookType: "command",
    timeout: 120,
    command: "codebase-memory-mcp cli index_repository --repo-path . --mode moderate",
  },
  {
    id: "rtkSummary",
    titleKey: "hooks.templates.rtkSummary.title",
    descKey: "hooks.templates.rtkSummary.desc",
    trigger: "post",
    hookType: "command",
    timeout: 60,
    command: "rtk summary git diff --stat",
  },
];

export default function HooksModal({ data, onClose: _onClose }: Props) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const agents = useAgentStore((s) => s.agents);
  const targetAgentId = String(data.id || data.agent_id || "");

  const [hooks, setHooks] = useState<Hook[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterAgent, setFilterAgent] = useState(targetAgentId);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Form
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [agentId, setAgentId] = useState(targetAgentId || agents[0]?.id || "");
  const [trigger, setTrigger] = useState<"pre" | "post" | "error" | "watch">("post");
  const [hookType, setHookType] = useState<"command" | "webhook">("webhook");
  const [command, setCommand] = useState("");
  const [url, setUrl] = useState("");
  const [headersJson, setHeadersJson] = useState("{}");
  const [timeoutSec, setTimeoutSec] = useState("30");
  const [abortOnFail, setAbortOnFail] = useState(false);

  const fetchHooks = useCallback(async (agent?: string) => {
    try {
      const data = await getHooks(agent || undefined);
      setHooks(data || []);
    } catch {
      setError(t("hooks.errors.fetch"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHooks(filterAgent);
  }, [filterAgent, fetchHooks]);

  const handleToggleEnabled = async (hook: Hook) => {
    try {
      await updateHook(hook.id, { enabled: !hook.enabled });
      await fetchHooks(filterAgent);
    } catch {
      setError(t("hooks.errors.update"));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteHook(id);
      if (expandedId === id) setExpandedId(null);
      await fetchHooks(filterAgent);
    } catch {
      setError(t("hooks.errors.delete"));
    }
  };

  const applyTemplate = (tpl: HookTemplate) => {
    setEditId(null);
    setAgentId(filterAgent || agents[0]?.id || "");
    setTrigger(tpl.trigger);
    setHookType(tpl.hookType);
    setCommand(tpl.command);
    setUrl("");
    setHeadersJson("{}");
    setTimeoutSec(String(tpl.timeout));
    setAbortOnFail(false);
    setShowForm(true);
    setError(null);
  };

  const openForm = (hook?: Hook) => {
    if (hook) {
      setEditId(hook.id);
      setAgentId(hook.agent_id || "");
      setTrigger(hook.trigger || "post");
      setHookType(hook.hook_type || "command");
      setCommand(hook.command || "");
      setUrl(hook.url || "");
      setHeadersJson(hook.headers_json || "{}");
      setTimeoutSec(String(hook.timeout ?? 30));
      setAbortOnFail(hook.abort_on_fail || false);
    } else {
      setEditId(null);
      setAgentId(filterAgent || agents[0]?.id || "");
      setTrigger("post");
      setHookType("webhook");
      setCommand("");
      setUrl("");
      setHeadersJson("{}");
      setTimeoutSec("30");
      setAbortOnFail(false);
    }
    setShowForm(true);
    setError(null);
  };

  const handleSave = async () => {
    if (!agentId) {
      setError(t("hooks.errors.agentRequired"));
      return;
    }
    if (hookType === "command" && !command.trim()) {
      setError(t("hooks.errors.commandRequired"));
      return;
    }
    if (hookType === "webhook" && !url.trim()) {
      setError(t("hooks.errors.webhookUrlRequired"));
      return;
    }

    const payload = {
      agent_id: agentId,
      trigger,
      hook_type: hookType,
      command: hookType === "command" ? command.trim() : "",
      url: hookType === "webhook" ? url.trim() : "",
      headers_json: hookType === "webhook" ? headersJson.trim() : "{}",
      timeout: Number.parseInt(timeoutSec, 10) || 30,
      enabled: true,
      abort_on_fail: abortOnFail,
    };

    try {
      if (editId) {
        await updateHook(editId, payload);
      } else {
        await createHook(payload);
      }
      setShowForm(false);
      setEditId(null);
      await fetchHooks(filterAgent);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("hooks.errors.save"));
    }
  };

  if (loading && hooks.length === 0 && !showForm) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Color.accent} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <InfoBanner
        title={t("infoBanners.hooks.title")}
        desc={t("infoBanners.hooks.desc")}
        linkText={t("infoBanners.hooks.linkText")}
        linkUrl="https://code.claude.com/docs/en/hooks"
      />
      {/* Filter row */}
      <View style={styles.filterRow}>
        {/* Agent selector */}
        <View style={styles.agentSelector}>
          <Text style={styles.filterLabel}>{t("hooks.agent")}</Text>
          {isDesktop ? (
            <select
              style={styles.select as Record<string, string | number>}
              value={filterAgent}
              onChange={(e: { target: { value: string } }) => setFilterAgent(e.target.value)}
            >
              <option value="">{t("hooks.allAgents")}</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.id}
                </option>
              ))}
            </select>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}>
              <View style={styles.pillRow}>
                <Pressable
                  style={[styles.pill, filterAgent === "" && styles.pillActive]}
                  onPress={() => setFilterAgent("")}
                  testID="hooks-agent-pill-all"
                >
                  <Text style={[styles.pillText, filterAgent === "" && styles.pillTextActive]}>{t("hooks.all")}</Text>
                </Pressable>
                {agents.map((a) => (
                  <Pressable
                    key={a.id}
                    style={[styles.pill, filterAgent === a.id && styles.pillActive]}
                    onPress={() => setFilterAgent(a.id)}
                    testID={`hooks-agent-pill-${a.id}`}
                  >
                    <Text style={[styles.pillText, filterAgent === a.id && styles.pillTextActive]}>{a.id}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
          )}
        </View>
        <Pressable style={styles.addBtn} onPress={() => openForm()} testID="hooks-add-hook-button">
          <Text style={styles.addBtnText}>{t("hooks.addHook")}</Text>
        </Pressable>
      </View>

      {!showForm && (
        <View style={styles.templatesSection}>
          <View style={styles.templatesHeader}>
            <Text style={styles.templatesTitle}>{t("hooks.examplesTitle")}</Text>
            <Text style={styles.templatesHint}>{t("hooks.examplesDesc")}</Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.templatesScroll}
            contentContainerStyle={styles.templatesRow}
          >
            {HOOK_TEMPLATES.map((tpl) => (
              <Pressable
                key={tpl.id}
                style={({ pressed }) => [styles.templateCard, pressed && { opacity: 0.8 }]}
                onPress={() => applyTemplate(tpl)}
                testID={`hooks-template-${tpl.id}`}
              >
                <View style={styles.templateBadgeRow}>
                  <Text style={styles.templateTrigger}>{tpl.trigger.toUpperCase()}</Text>
                  <Text style={styles.templateBadge}>{tpl.hookType}</Text>
                </View>
                <Text style={styles.templateTitle}>{t(tpl.titleKey)}</Text>
                <Text style={styles.templateDesc} numberOfLines={2}>
                  {t(tpl.descKey)}
                </Text>
                <Text style={styles.templateCmd} numberOfLines={2}>
                  {tpl.command}
                </Text>
                <Text style={styles.templateUse}>{t("hooks.useExample")}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Hook list */}
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 16 }}
      >
        {hooks.length === 0 && !showForm && (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{t("hooks.noHooksConfigured")}</Text>
          </View>
        )}

        {hooks.map((hook) => {
          const isExpanded = expandedId === hook.id;
          const hType = hook.hook_type || "command";
          return (
            <View key={hook.id} style={styles.hookItem}>
              <Pressable
                style={styles.hookHeader}
                onPress={() => setExpandedId(isExpanded ? null : hook.id)}
                testID={`hooks-list-item-toggle-${hook.id}`}
              >
                <Text style={styles.hookId} numberOfLines={1}>
                  {hook.id}
                </Text>
                <Text style={styles.hookAgent} numberOfLines={1}>
                  {hook.agent_id || "—"}
                </Text>
                <View
                  style={[
                    styles.badge,
                    (styles as Record<string, object>)[`badge_${hook.trigger}`] || styles.badge_pre,
                  ]}
                >
                  <Text style={styles.badgeText}>{hook.trigger}</Text>
                </View>
                <View style={[styles.badge, hType === "webhook" ? styles.badgeWebhook : styles.badgeCommand]}>
                  <Text style={[styles.badgeText, { color: hType === "webhook" ? Color.accent : "#FFB450" }]}>
                    {hType}
                  </Text>
                </View>
                <View style={[styles.dot, hook.enabled !== false && styles.dotOn]} />
                <Text style={styles.chevron}>{isExpanded ? "▾" : "▸"}</Text>
              </Pressable>

              {isExpanded && (
                <View style={styles.hookBody}>
                  <View style={styles.hookDetail}>
                    <Text style={styles.detailLabel}>{t("hooks.commandUrl")}</Text>
                    <Text style={styles.detailValue} numberOfLines={2}>
                      {hook.command || hook.url || "—"}
                    </Text>
                  </View>
                  <View style={styles.hookDetailRow}>
                    <View style={styles.hookDetail}>
                      <Text style={styles.detailLabel}>{t("hooks.timeout")}</Text>
                      <Text style={styles.detailValue}>{hook.timeout ?? 30}s</Text>
                    </View>
                    <View style={styles.hookDetail}>
                      <Text style={styles.detailLabel}>{t("hooks.abortOnFail")}</Text>
                      <Text style={styles.detailValue}>{hook.abort_on_fail ? t("common.yes") : t("common.no")}</Text>
                    </View>
                  </View>
                  <View style={styles.hookActions}>
                    <Pressable
                      style={[styles.miniToggle, hook.enabled !== false && styles.miniToggleOn]}
                      onPress={() => handleToggleEnabled(hook)}
                      testID={`hooks-list-item-enabled-switch-${hook.id}`}
                    >
                      <View style={[styles.miniKnob, hook.enabled !== false && styles.miniKnobOn]} />
                    </Pressable>
                    <Pressable
                      style={styles.hookActionBtn}
                      onPress={() => openForm(hook)}
                      testID={`hooks-list-item-edit-button-${hook.id}`}
                    >
                      <Text style={styles.hookActionBtnText}>{t("hooks.edit")}</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.hookActionBtn, styles.hookActionBtnDanger]}
                      onPress={() => handleDelete(hook.id)}
                      testID={`hooks-list-item-delete-button-${hook.id}`}
                    >
                      <Text style={[styles.hookActionBtnText, { color: Color.error }]}>{t("hooks.delete")}</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          );
        })}

        {/* Hook form */}
        {showForm && (
          <View style={styles.form}>
            <Text style={styles.formTitle}>{editId ? t("hooks.editHook") : t("hooks.addHookTitle")}</Text>

            <Text style={styles.formLabel}>{t("hooks.agent")}</Text>
            <View style={styles.pillRow}>
              {agents.map((a) => (
                <Pressable
                  key={a.id}
                  style={[styles.pill, agentId === a.id && styles.pillActive]}
                  onPress={() => setAgentId(a.id)}
                  testID={`hooks-form-agent-pill-${a.id}`}
                >
                  <Text style={[styles.pillText, agentId === a.id && styles.pillTextActive]}>{a.id}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.formLabel}>{t("hooks.trigger")}</Text>
            <View style={styles.pillRow}>
              {TRIGGERS.map((t) => (
                <Pressable
                  key={t}
                  style={[styles.pill, trigger === t && styles.pillActive]}
                  onPress={() => setTrigger(t)}
                  testID={`hooks-form-trigger-pill-${t}`}
                >
                  <Text style={[styles.pillText, trigger === t && styles.pillTextActive]}>{t.toUpperCase()}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.formLabel}>{t("hooks.hookType")}</Text>
            <View style={styles.pillRow}>
              {HOOK_TYPES.map((ht) => (
                <Pressable
                  key={ht}
                  style={[styles.pill, hookType === ht && styles.pillActive]}
                  onPress={() => setHookType(ht)}
                  testID={`hooks-form-hook-type-pill-${ht}`}
                >
                  <Text style={[styles.pillText, hookType === ht && styles.pillTextActive]}>{ht.toUpperCase()}</Text>
                </Pressable>
              ))}
            </View>

            {hookType === "command" ? (
              <View>
                <Text style={styles.formLabel}>{t("hooks.shellCommand")}</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder={t("hooks.shellCommandPlaceholder")}
                  placeholderTextColor={Color.textSecondary}
                  value={command}
                  onChangeText={setCommand}
                  autoCapitalize="none"
                  testID="hooks-form-command-input"
                />
              </View>
            ) : (
              <View>
                <Text style={styles.formLabel}>{t("hooks.webhookUrl")}</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder={t("hooks.webhookUrlPlaceholder")}
                  placeholderTextColor={Color.textSecondary}
                  value={url}
                  onChangeText={setUrl}
                  autoCapitalize="none"
                  testID="hooks-form-webhook-url-input"
                />
                <Text style={styles.formLabel}>{t("hooks.headersJson")}</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder={t("hooks.headersJsonPlaceholder")}
                  placeholderTextColor={Color.textSecondary}
                  value={headersJson}
                  onChangeText={setHeadersJson}
                  autoCapitalize="none"
                  testID="hooks-form-webhook-headers-input"
                />
              </View>
            )}

            <Text style={styles.formLabel}>{t("hooks.timeoutSeconds")}</Text>
            <TextInput
              style={styles.formInput}
              placeholder={t("hooks.timeoutPlaceholder")}
              placeholderTextColor={Color.textSecondary}
              value={timeoutSec}
              onChangeText={setTimeoutSec}
              keyboardType="numeric"
              testID="hooks-form-timeout-input"
            />

            <View style={styles.formToggleRow}>
              <Text style={styles.formLabel}>{t("hooks.abortOnFail")}</Text>
              <Pressable
                style={[styles.toggleSwitch, abortOnFail && styles.toggleSwitchOn]}
                onPress={() => setAbortOnFail(!abortOnFail)}
                testID="hooks-form-abort-on-fail-switch"
              >
                <View style={[styles.toggleSwitchKnob, abortOnFail && styles.toggleSwitchKnobOn]} />
              </Pressable>
            </View>

            <View style={styles.formActions}>
              <Pressable style={styles.formSaveBtn} onPress={handleSave} testID="hooks-form-save-button">
                <Text style={styles.formSaveText}>{editId ? t("modal.save") : t("hooks.create")}</Text>
              </Pressable>
              <Pressable
                style={styles.formCancelBtn}
                onPress={() => {
                  setShowForm(false);
                  setEditId(null);
                  setError(null);
                }}
                testID="hooks-form-cancel-button"
              >
                <Text style={styles.formCancelText}>{t("modal.cancel")}</Text>
              </Pressable>
            </View>
          </View>
        )}
      </ScrollView>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { padding: 40, alignItems: "center", justifyContent: "center" },
  templatesSection: {
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.06)",
  },
  templatesHeader: {
    paddingHorizontal: 16,
    marginBottom: 8,
    gap: 2,
  },
  templatesTitle: {
    fontSize: font.mini,
    fontWeight: "700",
    color: Color.accent,
    fontFamily: FontFamily.display,
    textTransform: "uppercase",
    letterSpacing: 1.2,
  },
  templatesHint: {
    fontSize: font.mini,
    color: Color.textMuted,
    fontFamily: FontFamily.sans,
  },
  templatesRow: {
    paddingHorizontal: 16,
    gap: 10,
  },
  templatesScroll: {
    flexGrow: 0,
    height: 168,
  },
  templateCard: {
    width: 230,
    backgroundColor: "rgba(0,0,0,0.2)",
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.12)",
    borderRadius: 8,
    padding: 10,
    gap: 5,
  },
  templateBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  templateTrigger: {
    fontSize: 9,
    fontWeight: "700",
    color: Color.accent,
    fontFamily: FontFamily.mono,
    backgroundColor: "rgba(129,236,255,0.1)",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 3,
  },
  templateBadge: {
    fontSize: 9,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
  },
  templateTitle: {
    fontSize: font.sm,
    fontWeight: "600",
    color: Color.text,
    fontFamily: FontFamily.sans,
  },
  templateDesc: {
    fontSize: font.mini,
    color: Color.textSecondary,
    fontFamily: FontFamily.sans,
    lineHeight: font.mini * 1.4,
  },
  templateCmd: {
    fontSize: 9,
    color: Color.accent,
    fontFamily: FontFamily.mono,
    backgroundColor: "rgba(0,0,0,0.3)",
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 4,
  },
  templateUse: {
    marginTop: 2,
    fontSize: font.mini,
    fontWeight: "700",
    color: Color.accent,
    fontFamily: FontFamily.display,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.06)",
  },
  filterLabel: {
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    marginRight: 6,
  },
  agentSelector: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  select: {
    backgroundColor: Color.cardAlt,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.2)",
    color: Color.text,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: font.sm,
    fontFamily: FontFamily.mono,
    minWidth: 160,
    borderRadius: 4,
  },
  addBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: Color.accent,
    borderWidth: 1,
    borderColor: Color.accent,
    borderRadius: 4,
  },
  addBtnText: {
    fontSize: font.sm,
    fontWeight: "700",
    color: Color.bg,
    fontFamily: FontFamily.mono,
  },
  pillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginVertical: 6,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.2)",
    backgroundColor: Color.cardAlt,
    borderRadius: 4,
  },
  pillActive: {
    borderColor: Color.accent,
    backgroundColor: "rgba(129,236,255,0.14)",
  },
  pillText: {
    fontSize: font.mini,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
  },
  pillTextActive: { color: Color.accent, fontWeight: "700" },
  empty: { alignItems: "center", paddingVertical: 32 },
  emptyText: {
    fontSize: font.base,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
  },
  // Hook item
  hookItem: {
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.04)",
  },
  hookHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  hookId: {
    fontSize: font.sm,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
    color: Color.text,
    flex: 1,
  },
  hookAgent: {
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    maxWidth: 120,
  },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
  badge_pre: { backgroundColor: "rgba(129,236,255,0.12)" },
  badge_post: { backgroundColor: "rgba(16,185,129,0.12)" },
  badge_error: { backgroundColor: "rgba(255,113,108,0.12)" },
  badge_watch: { backgroundColor: "rgba(255,215,9,0.12)" },
  badgeWebhook: { backgroundColor: "rgba(129,236,255,0.08)" },
  badgeCommand: { backgroundColor: "rgba(255,180,80,0.08)" },
  badgeText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.accent,
    textTransform: "uppercase",
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#444" },
  dotOn: { backgroundColor: Color.success },
  chevron: { fontSize: font.mini, color: "#4A5568" },
  // Hook body
  hookBody: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "rgba(0,0,0,0.18)",
    gap: 8,
  },
  hookDetail: { gap: 3 },
  hookDetailRow: { flexDirection: "row", gap: 24 },
  detailLabel: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  detailValue: {
    fontSize: font.sm,
    fontFamily: FontFamily.mono,
    color: Color.textTertiary,
  },
  hookActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 6,
  },
  miniToggle: {
    width: 40,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(255,255,255,0.1)",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  miniToggleOn: { backgroundColor: "rgba(129,236,255,0.3)" },
  miniKnob: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: Color.textSecondary,
  },
  miniKnobOn: { backgroundColor: Color.accent, alignSelf: "flex-end" },
  hookActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.2)",
    borderRadius: 4,
  },
  hookActionBtnDanger: { borderColor: "rgba(255,113,108,0.2)" },
  hookActionBtnText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.accent,
    fontFamily: FontFamily.mono,
  },
  // Form
  form: {
    padding: 16,
    backgroundColor: "#0F1A2E",
    borderTopWidth: 1,
    borderTopColor: "rgba(129,236,255,0.12)",
    gap: 10,
  },
  formTitle: {
    fontSize: font.base,
    fontWeight: "700",
    color: Color.accent,
    fontFamily: FontFamily.mono,
    marginBottom: 6,
  },
  formLabel: {
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  formInput: {
    backgroundColor: Color.bg,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.2)",
    color: Color.text,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: font.sm,
    fontFamily: FontFamily.mono,
    borderRadius: 4,
  },
  formToggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 6,
  },
  toggleSwitch: {
    width: 48,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(255,255,255,0.1)",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  toggleSwitchOn: { backgroundColor: "rgba(129,236,255,0.3)" },
  toggleSwitchKnob: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Color.textSecondary,
  },
  toggleSwitchKnobOn: { backgroundColor: Color.accent, alignSelf: "flex-end" },
  formActions: { flexDirection: "row", gap: 12, marginTop: 12 },
  formSaveBtn: {
    flex: 1,
    backgroundColor: Color.accent,
    paddingVertical: 11,
    alignItems: "center",
    borderRadius: 4,
  },
  formSaveText: { fontSize: font.base, fontWeight: "700", color: Color.bg },
  formCancelBtn: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.06)",
    paddingVertical: 11,
    alignItems: "center",
    borderRadius: 4,
  },
  formCancelText: {
    fontSize: font.base,
    fontWeight: "600",
    color: Color.textSecondary,
  },
  errorText: {
    color: Color.error,
    fontSize: font.sm,
    textAlign: "center",
    marginTop: 10,
    fontFamily: FontFamily.mono,
    paddingHorizontal: 16,
  },
});
