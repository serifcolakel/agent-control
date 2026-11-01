import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import {
  AnthropicIcon,
  BanIcon,
  CodeBracketsIcon,
  DuplicateIcon,
  GearIcon,
  GlobeIcon,
  LightningIcon,
  SaveIcon,
  TerminalIcon,
  TrashIcon,
} from "@/components/icons/Icons";
import InfoTip from "@/components/shared/InfoTip";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import {
  createAgent,
  createSkill,
  deleteAgent,
  getAgentDocs,
  getAgentPrompt,
  getAgentStates,
  getAgents,
  getCliInstallStatus,
  getCliModels,
  getGlobalAgents,
  getSkills,
  resolveCliPath,
  setAgentDocs,
  setAgentPrompt,
  updateAgent,
} from "@/services/api";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import type { GlobalCliAgent, Skill, ToolStatus } from "@/types";
import { ModalType } from "@/types";
import InfoBanner from "../shared/InfoBanner";

interface ControlPlaneModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

const PROVIDERS = ["cli", "claude", "noop"] as const;
const CLI_TOOLS = ["codex", "claude", "gemini", "opencode", "copilot"] as const;
const LAUNCHD_MODES = ["daemon", "job", "cron"] as const;
const TASK_SOURCES = ["local", "none"] as const;

const DEFAULT_WORKING_DIRS = [".", "agent-ctrl", "engine", "reference"];

export default function ControlPlaneModal({ data, onClose: _onClose }: ControlPlaneModalProps) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 992;
  const { agents, agentStates, setAgents, setAgentStates } = useAgentStore();
  const openModal = useUiStore((s) => s.openModal);

  const initialId = data?.id ? String(data.id) : null;
  const [selectedId, setSelectedId] = useState<string | null>(initialId);
  const [mobileTab, setMobileTab] = useState<"agents" | "config" | "engine">(initialId ? "config" : "agents");
  const autoSelectedRef = useRef(false);

  const [agentId, setAgentId] = useState("");
  const [role, setRole] = useState("");
  const [provider, setProvider] = useState<string>("cli");
  const [cliTool, setCliTool] = useState("opencode");
  const [cliBinaryPath, setCliBinaryPath] = useState("");
  const [cliAgent, setCliAgent] = useState("");
  const [cliCommand, setCliCommand] = useState("");
  const [model, setModel] = useState("");
  const [timeout, setTimeout_] = useState("1200");
  const [launchdMode, setLaunchdMode] = useState("daemon");
  const [startInterval, setStartInterval] = useState("60");
  const [cronExpression, setCronExpression] = useState("");
  const [cronHint, setCronHint] = useState("");
  const [labelPrefix, setLabelPrefix] = useState("com.agentctrl");
  const [workingDir, setWorkingDir] = useState(".");
  const [gitRepo, setGitRepo] = useState("");
  const [showGitSection, setShowGitSection] = useState(false);
  const [gitBranch, setGitBranch] = useState("main");
  const [gitTargetDir, setGitTargetDir] = useState("");
  const [gitSyncStatus, setGitSyncStatus] = useState("Ready");
  const [taskSource, setTaskSource] = useState<string>("local");
  const [taskPath, setTaskPath] = useState("data/tasks");
  const [runWithoutTasks, setRunWithoutTasks] = useState(false);
  const [agentDocs, setAgentDocs_] = useState("");
  const [promptInstruction, setPromptInstruction] = useState("");
  const [promptFilePath, setPromptFilePath] = useState("-");
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [availableSkills, setAvailableSkills] = useState<Skill[]>([]);
  const [expandedSkill, setExpandedSkill] = useState<string | null>(null);
  const [showSkillForm, setShowSkillForm] = useState(false);
  const [skillName, setSkillName] = useState("");
  const [skillDesc, setSkillDesc] = useState("");
  const [skillContent, setSkillContent] = useState("");
  const [availableModels, setAvailableModels] = useState<{ value: string; label: string }[]>([]);
  const [showModelDropdown, setShowModelDropdown] = useState(false);
  const [availableAgents, setAvailableAgents] = useState<GlobalCliAgent[]>([]);
  const [showAgentDropdown, setShowAgentDropdown] = useState(false);

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [cliStatus, setCliStatus] = useState<ToolStatus[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const fetchLatestAgents = useCallback(async () => {
    try {
      const [updatedAgents, updatedStates] = await Promise.all([getAgents(), getAgentStates().catch(() => [])]);
      setAgents(updatedAgents);
      setAgentStates(updatedStates);
    } catch (e) {
      console.warn("Failed to refresh agents list in control plane", e);
    }
  }, [setAgents, setAgentStates]);

  const loadSkills = useCallback(async () => {
    try {
      const skills = await getSkills();
      setAvailableSkills(skills);
    } catch (e) {
      console.warn("Failed to load skills", e);
    }
  }, []);

  const handleCreateSkill = async () => {
    if (!skillName.trim() || !skillContent.trim()) return;
    try {
      await createSkill({
        name: skillName.trim(),
        description: skillDesc.trim(),
        content: skillContent,
      });
      setSkillName("");
      setSkillDesc("");
      setSkillContent("");
      setShowSkillForm(false);
      await loadSkills();
    } catch (e) {
      console.warn("Failed to create skill", e);
    }
  };

  const generateDefaultCommand = useCallback(async (tool: string, mdl: string) => {
    const modelArg = mdl.trim() ? `-m ${mdl.trim()}` : "";
    try {
      const data = (await resolveCliPath(tool)) as Record<string, string>;
      if (data.command) {
        return data.command.replace("{model_arg}", modelArg);
      }
      if (data.binary) {
        return `/bin/cat "{prompt_file}" | "${data.binary}" exec ${modelArg || "-m {model}"} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -`;
      }
    } catch {}
    return `/bin/cat "{prompt_file}" | ${tool} exec ${modelArg || "-m {model}"} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -`;
  }, []);

  useEffect(() => {
    fetchLatestAgents();
    getCliInstallStatus()
      .then(setCliStatus)
      .catch(() => {});
    loadSkills();
  }, [fetchLatestAgents, loadSkills]);

  const fetchModels = useCallback(async (tool: string, prov: string) => {
    try {
      const res = await getCliModels(tool, prov);
      const raw = (res.models || []) as string[];
      const items = raw.map((m) => ({ value: m, label: m }));
      setAvailableModels(items);
    } catch {
      setAvailableModels([]);
    }
  }, []);

  useEffect(() => {
    if (cliTool || provider) {
      fetchModels(cliTool, provider);
    } else {
      setAvailableModels([]);
    }
  }, [cliTool, provider, fetchModels]);

  const filteredModels = useMemo(() => {
    const q = model.toLowerCase().trim();
    if (!q) return availableModels;
    return availableModels.filter(
      (m) => m.value.toLowerCase().includes(q) || (m.label || "").toLowerCase().includes(q),
    );
  }, [availableModels, model]);

  useEffect(() => {
    let cancelled = false;
    getGlobalAgents(cliTool)
      .then((items) => {
        if (!cancelled) setAvailableAgents(items);
      })
      .catch(() => {
        if (!cancelled) setAvailableAgents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [cliTool]);

  const filteredAgents = useMemo(() => {
    const q = cliAgent.toLowerCase().trim();
    if (!q) return availableAgents;
    return availableAgents.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.description || "").toLowerCase().includes(q) ||
        (a.model || "").toLowerCase().includes(q),
    );
  }, [availableAgents, cliAgent]);

  const openDirBrowser = useCallback(
    (target: "workingDir" | "taskPath", initialVal: string, currentGitRepo: string) => {
      openModal(ModalType.DirBrowser, {
        target,
        initialPath: initialVal || ".",
        onSelect: (path: string) => {
          if (target === "workingDir") {
            setWorkingDir(path);
            if (path === "[Clone from Git...]" || currentGitRepo.trim().length > 0) {
              setShowGitSection(true);
            } else {
              setShowGitSection(false);
            }
          } else {
            setTaskPath(path);
          }
        },
      });
    },
    [openModal],
  );

  const resetForm = () => {
    setSelectedId(null);
    setAgentId("");
    setRole("");
    setProvider("cli");
    setCliTool("opencode");
    setCliBinaryPath("");
    setCliAgent("");
    setCliCommand("");
    setModel("");
    setTimeout_("1200");
    setLaunchdMode("daemon");
    setStartInterval("60");
    setCronExpression("");
    setCronHint("");
    setLabelPrefix("com.agentctrl");
    setWorkingDir(".");
    setGitRepo("");
    setShowGitSection(false);
    setGitBranch("main");
    setGitTargetDir("");
    setGitSyncStatus("Ready");
    setTaskSource("local");
    setTaskPath("data/tasks");
    setRunWithoutTasks(false);
    setAgentDocs_("");
    setPromptInstruction("");
    setPromptFilePath("-");
    setSelectedSkills([]);
    setStatusMsg(null);
    setFieldErrors({});
  };

  const validateCronExpression = (expr: string): string | null => {
    if (!expr) return "Cron expression is empty";
    const parts = expr.split(/\s+/);
    if (parts.length !== 5) return `Cron expression must have exactly 5 fields, got ${parts.length}`;
    const names = ["minute", "hour", "day-of-month", "month", "day-of-week"];
    const limits: [number, number][] = [
      [0, 59],
      [0, 23],
      [1, 31],
      [1, 12],
      [0, 7],
    ];
    for (let i = 0; i < 5; i++) {
      const err = validateCronField(parts[i], limits[i][0], limits[i][1]);
      if (err) return `Invalid ${names[i]} field '${parts[i]}': ${err}`;
    }
    return null;
  };

  const validateCronField = (raw: string, lo: number, hi: number): string | null => {
    if (raw === "*") return null;
    if (/^\*\/\d+$/.test(raw)) {
      const step = Number.parseInt(raw.slice(2), 10);
      if (step < 1) return "step must be >= 1";
      return null;
    }
    if (/^[\d,-]+$/.test(raw)) {
      for (const token of raw.split(",")) {
        if (token.includes("-")) {
          const [a, b] = token.split("-", 2);
          if (!/^\d+$/.test(a) || !/^\d+$/.test(b)) return `invalid range '${token}'`;
          const va = Number.parseInt(a, 10);
          const vb = Number.parseInt(b, 10);
          if (va < lo || va > hi || vb < lo || vb > hi) return `value ${token} out of range [${lo}, ${hi}]`;
        } else {
          if (!/^\d+$/.test(token)) return `invalid value '${token}'`;
          const v = Number.parseInt(token, 10);
          if (v < lo || v > hi) return `value ${v} out of range [${lo}, ${hi}]`;
        }
      }
      return null;
    }
    return "unexpected characters";
  };

  const handleCronChange = (val: string) => {
    setCronExpression(val);
    if (launchdMode === "cron" && val.trim()) {
      const err = validateCronExpression(val.trim());
      if (err) {
        setCronHint(`⚠ ${err}`);
      } else {
        setCronHint("✓ Valid cron expression");
      }
    } else {
      setCronHint("");
    }
  };

  const checkGitPanelVisibility = useCallback((wd: string, repo: string) => {
    if (wd === "[Clone from Git...]" || repo.trim().length > 0) {
      setShowGitSection(true);
    } else {
      setShowGitSection(false);
    }
  }, []);

  const handleWorkingDirChange = (val: string) => {
    setWorkingDir(val);
    checkGitPanelVisibility(val, gitRepo);
  };

  const handleGitRepoChange = (val: string) => {
    setGitRepo(val);
    checkGitPanelVisibility(workingDir, val);
  };

  const handleSelectAgent = useCallback(
    async (id: string) => {
      const agent = agents.find((a) => a.id === id);
      if (!agent) return;
      setSelectedId(id);
      setAgentId(agent.id);
      setRole(agent.role || "");
      setProvider(agent.provider || "cli");
      const tool = agent.cli_tool || "opencode";
      setCliTool(tool);
      setCliBinaryPath(agent.cli_binary_path || "");
      setCliAgent(agent.cli_agent || "");
      setModel(agent.model || "");
      setTimeout_(String(agent.timeout_seconds ?? 1200));
      setWorkingDir(agent.runtime?.working_dir || ".");
      setLaunchdMode(agent.launchd?.mode || "daemon");
      setStartInterval(String(agent.launchd?.start_interval || 60));
      setCronExpression(agent.launchd?.cron_expression || "");
      setCronHint("");
      setLabelPrefix(agent.launchd?.label_prefix || "com.agentctrl");
      setTaskSource(agent.task_source?.type || "local");
      setTaskPath(agent.task_source?.type === "local" ? agent.task_source?.path || "" : agent.task_source?.repo || "");
      setRunWithoutTasks(agent.runtime?.run_without_tasks || false);
      setGitRepo(agent.git_config?.repo || "");
      setGitBranch(agent.git_config?.branch || "main");
      setGitTargetDir(agent.git_config?.target_dir || "");
      setSelectedSkills(agent.skills || []);
      setStatusMsg(null);
      setFieldErrors({});

      if (agent.cli_command) {
        setCliCommand(agent.cli_command);
      } else {
        const generated = await generateDefaultCommand(tool, agent.model || "");
        setCliCommand(generated);
      }

      try {
        const p = await getAgentPrompt(id);
        setPromptInstruction(p.prompt || "");
        setPromptFilePath(p.path || "-");
      } catch {
        setPromptInstruction("");
        setPromptFilePath("-");
      }

      try {
        const d = await getAgentDocs(id);
        setAgentDocs_(d.docs || "");
      } catch {
        setAgentDocs_("");
      }
    },
    [agents, generateDefaultCommand],
  );

  // Auto-select agent when modal opens with a pre-set id and agents are loaded
  useEffect(() => {
    if (initialId && agents.length > 0 && !autoSelectedRef.current) {
      const agent = agents.find((a) => a.id === initialId);
      if (agent) {
        autoSelectedRef.current = true;
        handleSelectAgent(initialId);
      }
    }
  }, [initialId, agents, handleSelectAgent]);

  const validate = (): boolean => {
    const errors: Record<string, string> = {};
    if (!agentId.trim()) errors.id = "Agent ID is required";
    if (!role.trim()) errors.role = "Role is required";
    if (provider === "cli" && !cliCommand.includes("{prompt_file}")) {
      errors.cliCommand = "CLI command must include {prompt_file}";
    }
    if (launchdMode === "cron") {
      const cronErr = validateCronExpression(cronExpression.trim());
      if (cronErr) errors.cronExpression = cronErr;
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    setStatusMsg(null);
    const payload: Record<string, unknown> = {
      id: agentId.trim(),
      role: role.trim(),
      provider,
      model: model.trim() || undefined,
      enabled: true,
      cli_binary_path: cliBinaryPath.trim() || undefined,
      cli_tool: cliTool.trim(),
      cli_agent: cliAgent.trim() || undefined,
      cli_command: cliCommand.trim() || undefined,
      timeout_seconds: Number.parseInt(timeout, 10) || 1200,
      runtime: {
        working_dir: workingDir.trim() || ".",
        run_without_tasks: runWithoutTasks,
      },
      skills: selectedSkills,
      task_source: {
        type: taskSource,
        path: taskSource === "local" ? taskPath.trim() : undefined,
      },
      git_config: { repo: gitRepo.trim(), branch: gitBranch.trim() || "main", target_dir: gitTargetDir.trim() },
      launchd: {
        mode: launchdMode,
        label_prefix: labelPrefix.trim() || "com.agentctrl",
        keep_alive: true,
        start_interval: launchdMode !== "cron" ? Number.parseInt(startInterval, 10) || 60 : undefined,
        cron_expression: launchdMode === "cron" ? cronExpression.trim() || undefined : undefined,
      },
    };
    try {
      if (selectedId) {
        const res = await updateAgent(selectedId, payload);
        if (!res?.id) throw new Error("Failed to update agent node");
      } else {
        const res = await createAgent(payload);
        if (!res?.id) throw new Error("Failed to create agent node");
      }

      const savedId = selectedId || agentId;

      if (promptInstruction.trim()) {
        await setAgentPrompt(savedId, promptInstruction).catch(() => {});
      }
      if (agentDocs.trim()) {
        await setAgentDocs(savedId, agentDocs).catch(() => {});
      }

      await fetchLatestAgents();
      setSelectedId(savedId);
      setStatusMsg({ text: "Agent configuration saved successfully.", ok: true });
    } catch (err: unknown) {
      setStatusMsg({ text: err instanceof Error ? err.message : "Failed to save agent settings", ok: false });
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = () => {
    setSelectedId(null);
    setAgentId(`${agentId}-copy`);
    setStatusMsg({ text: "Duplicating. Review ID and click SAVE to commit.", ok: true });
  };

  const handleDelete = async () => {
    if (!selectedId) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await deleteAgent(selectedId);
      if (!res?.ok) throw new Error("Failed to delete agent node");
      await fetchLatestAgents();
      resetForm();
    } catch (err: unknown) {
      setStatusMsg({ text: err instanceof Error ? err.message : "Failed to delete agent node", ok: false });
    } finally {
      setSaving(false);
    }
  };

  const toggleSkill = (name: string) => {
    setSelectedSkills((prev) => (prev.includes(name) ? prev.filter((s) => s !== name) : [...prev, name]));
  };

  const cliBadge = cliStatus.find((c) => c.name === cliTool);

  const getProviderIcon = (p: string, active: boolean) => {
    const color = active ? Color.accent : Color.textSecondary;
    if (p === "cli") return <TerminalIcon size={11} color={color} />;
    if (p === "claude") return <AnthropicIcon size={11} color={color} />;
    return <BanIcon size={11} color={color} />;
  };

  const getCliToolIcon = (tool: string, active: boolean) => {
    const color = active ? Color.accent : Color.textSecondary;
    if (tool === "codex") return <CodeBracketsIcon size={11} color={color} />;
    if (tool === "claude") return <AnthropicIcon size={11} color={color} />;
    if (tool === "gemini") return <LightningIcon size={11} color={color} />;
    if (tool === "opencode") return <LightningIcon size={11} color={color} />;
    return <GlobeIcon size={11} color={color} />;
  };

  const handleBrowseWorkingDir = useCallback(async () => {
    openDirBrowser("workingDir", workingDir, gitRepo);
  }, [openDirBrowser, workingDir, gitRepo]);

  const handleBrowseTaskDir = useCallback(async () => {
    openDirBrowser("taskPath", taskPath, gitRepo);
  }, [openDirBrowser, taskPath, gitRepo]);

  const _workingDirOptions = React.useMemo(() => {
    const set = new Set([...DEFAULT_WORKING_DIRS, workingDir]);
    return Array.from(set);
  }, [workingDir]);

  const FieldError = ({ field }: { field: string }) => {
    if (!fieldErrors[field]) return null;
    return <Text style={styles.fieldError}>{fieldErrors[field]}</Text>;
  };

  const renderFormPart1 = () => (
    <>
      {/* ID */}
      <CtrlRow label="ID">
        <TextInput
          style={[styles.input, styles.mono]}
          value={agentId}
          onChangeText={(v) => {
            setAgentId(v);
            setFieldErrors((e) => ({ ...e, id: "" }));
          }}
          placeholder="e.g. dev-agent"
          placeholderTextColor="#4A5568"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!selectedId}
          testID="control-plane-agent-id-input"
        />
        <FieldError field="id" />
      </CtrlRow>

      {/* Role */}
      <CtrlRow label="Role">
        <TextInput
          style={[styles.input, selectedId ? styles.inputDisabled : null]}
          value={role}
          onChangeText={(v) => {
            setRole(v);
            setFieldErrors((e) => ({ ...e, role: "" }));
          }}
          placeholder="e.g. Developer Agent"
          placeholderTextColor="#4A5568"
          testID="control-plane-agent-role-input"
        />
        <FieldError field="role" />
      </CtrlRow>

      {/* Provider */}
      <CtrlRow label={t("agent.provider")}>
        <View style={styles.pillRow}>
          {PROVIDERS.map((p) => (
            <Pressable
              key={p}
              style={[styles.pill, provider === p && styles.pillActive]}
              onPress={() => setProvider(p)}
              testID={`control-plane-provider-pill-${p}`}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                {getProviderIcon(p, provider === p)}
                <Text style={[styles.pillText, provider === p && styles.pillTextActive]}>{p.toUpperCase()}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      </CtrlRow>

      {/* CLI Tool */}
      <CtrlRow label="CLI Tool">
        <View style={styles.rowWithBadge}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}>
            <View style={styles.pillRow}>
              {CLI_TOOLS.map((t) => (
                <Pressable
                  key={t}
                  style={[styles.pill, cliTool === t && styles.pillActive]}
                  onPress={async () => {
                    setCliTool(t);
                    const generated = await generateDefaultCommand(t, model);
                    setCliCommand(generated);
                  }}
                  testID={`control-plane-cli-tool-pill-${t}`}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                    {getCliToolIcon(t, cliTool === t)}
                    <Text style={[styles.pillText, cliTool === t && styles.pillTextActive]}>{t.toUpperCase()}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          </ScrollView>
          {cliBadge && (
            <View
              style={[
                styles.cliBadge,
                { backgroundColor: cliBadge.installed ? "rgba(16,185,129,0.12)" : "rgba(255,113,108,0.1)" },
              ]}
            >
              <Text style={[styles.cliBadgeText, { color: cliBadge.installed ? Color.success : Color.error }]}>
                {cliBadge.installed ? "✓ FOUND" : "✗ MISSING"}
              </Text>
            </View>
          )}
        </View>
      </CtrlRow>

      {/* CLI Binary Path */}
      <CtrlRow label="CLI Binary Path">
        <TextInput
          style={[styles.input, styles.mono]}
          value={cliBinaryPath}
          onChangeText={setCliBinaryPath}
          placeholder="/opt/homebrew/bin/opencode (optional)"
          placeholderTextColor="#4A5568"
          autoCapitalize="none"
          testID="control-plane-cli-binary-path-input"
        />
      </CtrlRow>

      {/* CLI Agent */}
      <CtrlRow label="CLI Agent">
        <View style={styles.inputRow}>
          <TextInput
            style={[styles.input, styles.mono, { flex: 1 }]}
            value={cliAgent}
            onChangeText={setCliAgent}
            placeholder={availableAgents.length > 0 ? "Optional — pick a global agent" : "No global agents yet"}
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
            onFocus={() => {
              setShowAgentDropdown(true);
              getGlobalAgents(cliTool)
                .then(setAvailableAgents)
                .catch(() => setAvailableAgents([]));
            }}
            testID="control-plane-cli-agent-input"
          />
          {(filteredAgents.length > 0 || availableAgents.length > 0) && (
            <Pressable
              style={styles.browseBtn}
              onPress={() => setShowAgentDropdown(!showAgentDropdown)}
              testID="control-plane-cli-agent-dropdown-toggle-button"
            >
              <Text style={styles.browseBtnText}>{showAgentDropdown ? "▲" : "▼"}</Text>
            </Pressable>
          )}
          <Pressable
            style={styles.editorBtn}
            onPress={() => openModal(ModalType.GlobalAgents, { tool: cliTool })}
            testID="control-plane-manage-global-agents-button"
          >
            <Text style={styles.editorBtnText}>MANAGE</Text>
          </Pressable>
        </View>
        {showAgentDropdown && (
          <ScrollView style={styles.suggestionsBox} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            <Pressable
              style={styles.suggestionItem}
              onPress={() => {
                setCliAgent("");
                setShowAgentDropdown(false);
              }}
              testID="control-plane-cli-agent-suggestion-none"
            >
              <Text style={styles.suggestionText}>— No agent (use CLI default) —</Text>
            </Pressable>
            {filteredAgents.map((agent) => (
              <Pressable
                key={`${agent.tool}-${agent.name}`}
                style={styles.suggestionItem}
                onPress={() => {
                  setCliAgent(agent.name);
                  setShowAgentDropdown(false);
                }}
                testID={`control-plane-cli-agent-suggestion-button-${agent.name}`}
              >
                <View
                  style={{ flexDirection: "row", justifyContent: "space-between", width: "100%", alignItems: "center" }}
                >
                  <Text style={styles.suggestionText}>{agent.name}</Text>
                  <Text style={styles.suggestionValue}>{agent.model || agent.description || ""}</Text>
                </View>
              </Pressable>
            ))}
            {filteredAgents.length === 0 ? <Text style={styles.mini}>No agents match “{cliAgent}”.</Text> : null}
          </ScrollView>
        )}
        <Text style={styles.mini}>
          {cliTool === "opencode" ? (
            <>
              Injected as <Text style={styles.mono}>--agent &lt;name&gt;</Text> (via {"{agent_arg}"}).
            </>
          ) : cliTool === "gemini" ? (
            <>Available to Gemini as a subagent; invoke with @&lt;name&gt;.</>
          ) : (
            <>Created in {cliTool}'s global agent directory for its agent system.</>
          )}
        </Text>
      </CtrlRow>

      {/* CLI Command */}
      <View style={styles.field}>
        <View style={styles.rowHead}>
          <Text style={styles.label}>CLI Command</Text>
          <Pressable
            onPress={() => {
              openModal(ModalType.CliDocsHelp, { currentTool: cliTool });
            }}
            testID="control-plane-cli-command-docs-button"
          >
            <Text style={styles.docsLink}>{cliTool.toUpperCase()} CLI DOCS & EXAMPLES ↗</Text>
          </Pressable>
        </View>
        <View style={styles.inputRow}>
          <TextInput
            style={[styles.input, styles.mono, { flex: 1 }]}
            value={cliCommand}
            onChangeText={(v) => {
              setCliCommand(v);
              setFieldErrors((e) => ({ ...e, cliCommand: "" }));
            }}
            placeholder={'codex exec "$(cat {prompt_file})"'}
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
            testID="control-plane-cli-command-input"
          />
        </View>
        <Text style={styles.mini}>{"{prompt_file}"} is required</Text>
        <FieldError field="cliCommand" />
      </View>

      {/* Model */}
      <CtrlRow label={t("agent.model")}>
        <View style={styles.inputRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={model}
            onChangeText={setModel}
            placeholder="optional — e.g. gemini-2.5-flash"
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
            onFocus={() => setShowModelDropdown(true)}
            testID="control-plane-model-input"
          />
          {filteredModels.length > 0 && (
            <Pressable
              style={styles.browseBtn}
              onPress={() => setShowModelDropdown(!showModelDropdown)}
              testID="control-plane-model-dropdown-toggle-button"
            >
              <Text style={styles.browseBtnText}>{showModelDropdown ? "▲" : "▼"}</Text>
            </Pressable>
          )}
        </View>
        {showModelDropdown && filteredModels.length > 0 && (
          <ScrollView style={styles.suggestionsBox} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {filteredModels.map((m) => (
              <Pressable
                key={m.value}
                style={styles.suggestionItem}
                onPress={() => {
                  setModel(m.value);
                  setShowModelDropdown(false);
                }}
                testID={`control-plane-model-suggestion-button-${m.value}`}
              >
                <View
                  style={{ flexDirection: "row", justifyContent: "space-between", width: "100%", alignItems: "center" }}
                >
                  <Text style={styles.suggestionText}>{m.label || m.value}</Text>
                  <Text style={styles.suggestionValue}>{m.value}</Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </CtrlRow>

      {/* Timeout */}
      <CtrlRow
        label="Timeout (sec)"
        tooltipText="Maximum seconds a provider run is allowed before timing out. Default 1200 (20 min)."
      >
        <View style={styles.inputRow}>
          <TextInput
            style={[styles.input, styles.mono, { flex: 1 }]}
            value={timeout}
            onChangeText={setTimeout_}
            placeholder="1200"
            placeholderTextColor="#4A5568"
            keyboardType="numeric"
            testID="control-plane-timeout-input"
          />
        </View>
        <Text style={styles.mini}>
          Maximum seconds a provider run is allowed before timing out. Default 1200 (20 min).
        </Text>
      </CtrlRow>

      {/* Launchd Mode */}
      <CtrlRow label="Launchd Mode">
        <View style={styles.pillRow}>
          {LAUNCHD_MODES.map((m) => (
            <Pressable
              key={m}
              style={[styles.pill, launchdMode === m && styles.pillActive]}
              onPress={() => setLaunchdMode(m)}
              testID={`control-plane-launchd-mode-pill-${m}`}
            >
              <Text style={[styles.pillText, launchdMode === m && styles.pillTextActive]}>{m}</Text>
            </Pressable>
          ))}
        </View>
      </CtrlRow>

      {launchdMode !== "cron" && (
        <CtrlRow label="Interval (sec)">
          <TextInput
            style={[styles.input, styles.mono]}
            value={startInterval}
            onChangeText={setStartInterval}
            placeholder="60"
            placeholderTextColor="#4A5568"
            keyboardType="numeric"
            testID="control-plane-interval-input"
          />
        </CtrlRow>
      )}

      {launchdMode === "cron" && (
        <CtrlRow label="Cron Expression">
          <TextInput
            style={[styles.input, styles.mono, fieldErrors.cronExpression ? styles.inputError : null]}
            value={cronExpression}
            onChangeText={handleCronChange}
            placeholder="*/5 * * * *"
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
            testID="control-plane-cron-expression-input"
          />
          {cronHint ? (
            <Text style={[styles.mini, { color: cronHint.includes("✓") ? Color.success : Color.error, marginTop: 2 }]}>
              {cronHint}
            </Text>
          ) : null}
          <FieldError field="cronExpression" />
        </CtrlRow>
      )}

      {/* Label Prefix */}
      <CtrlRow label="Launchd Label Prefix">
        <TextInput
          style={[styles.input, styles.mono]}
          value={labelPrefix}
          onChangeText={setLabelPrefix}
          placeholder="com.agentctrl"
          placeholderTextColor="#4A5568"
          autoCapitalize="none"
          testID="control-plane-label-prefix-input"
        />
      </CtrlRow>

      {/* Working Dir */}
      <CtrlRow label="Working Dir">
        <View style={styles.inputRow}>
          <TextInput
            style={[styles.input, styles.mono, { flex: 1 }]}
            value={workingDir}
            onChangeText={handleWorkingDirChange}
            placeholder="."
            placeholderTextColor="#4A5568"
            autoCapitalize="none"
            testID="control-plane-working-dir-input"
          />
          <Pressable
            style={styles.browseBtn}
            onPress={handleBrowseWorkingDir}
            testID="control-plane-working-dir-browse-button"
          >
            <Text style={styles.browseBtnText}>BROWSE</Text>
          </Pressable>
        </View>
      </CtrlRow>

      {/* Git Integration Section */}
      <Pressable
        style={styles.gitToggleBtn}
        onPress={() => setShowGitSection(!showGitSection)}
        testID="control-plane-git-toggle-button"
      >
        <Text style={styles.gitToggleBtnText}>{showGitSection ? "− HIDE GIT SYNC" : "+ GIT SYNC"}</Text>
      </Pressable>

      {showGitSection && (
        <View style={styles.gitContainer}>
          <View style={styles.gitHeader}>
            <Text style={styles.gitHeaderText}>Git Repository Sync</Text>
          </View>
          <CtrlRow label="Git Repo URL">
            <TextInput
              style={[styles.input, styles.mono]}
              value={gitRepo}
              onChangeText={handleGitRepoChange}
              placeholder="git@github.com:user/repo.git"
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
              testID="control-plane-git-repo-url-input"
            />
          </CtrlRow>
          <View style={styles.twoCol}>
            <View style={[styles.fieldInline, { flex: 1 }]}>
              <Text style={styles.label}>Branch</Text>
              <TextInput
                style={styles.input}
                value={gitBranch}
                onChangeText={setGitBranch}
                placeholder="main"
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
                testID="control-plane-git-branch-input"
              />
            </View>
            <View style={[styles.fieldInline, { flex: 2 }]}>
              <Text style={styles.label}>Workspace Folder</Text>
              <TextInput
                style={[styles.input, styles.mono]}
                value={gitTargetDir}
                onChangeText={setGitTargetDir}
                placeholder="e.g. /Users/username/Projects/my-project"
                placeholderTextColor="#4A5568"
                autoCapitalize="none"
                testID="control-plane-git-workspace-folder-input"
              />
            </View>
          </View>
          <View style={styles.gitActions}>
            <Pressable
              style={styles.btnGitSync}
              onPress={() => setGitSyncStatus("Syncing...")}
              testID="control-plane-git-sync-button"
            >
              <Text style={styles.btnGitSyncText}>Clone / Sync Branch</Text>
            </Pressable>
            <Text style={styles.gitSyncStatus}>{gitSyncStatus}</Text>
          </View>
        </View>
      )}
    </>
  );

  const renderSkillsContent = () => (
    <>
      {availableSkills.length === 0 && (
        <Text style={styles.skillsEmpty}>No skills found in .agents/skills folders.</Text>
      )}
      {availableSkills.map((skill) => {
        const active = selectedSkills.includes(skill.name);
        const isExpanded = expandedSkill === skill.name;
        return (
          <View key={skill.name}>
            <Pressable
              style={[styles.skillRow, active && styles.skillRowActive]}
              onPress={() => setExpandedSkill(isExpanded ? null : skill.name)}
              testID={`control-plane-skill-row-${skill.name}`}
            >
              <Pressable
                hitSlop={4}
                onPress={() => toggleSkill(skill.name)}
                style={[styles.skillCheck, active && styles.skillCheckActive]}
                testID={`control-plane-skill-check-${skill.name}`}
              >
                {active && <Text style={styles.skillCheckMark}>✓</Text>}
              </Pressable>
              <View style={{ flex: 1 }}>
                <View style={styles.skillRowHeader}>
                  <Text style={[styles.skillName, active && styles.skillNameActive]}>{skill.name}</Text>
                  <Text style={styles.skillChevron}>{isExpanded ? "▾" : "▸"}</Text>
                </View>
                <Text style={styles.skillHint}>{skill.description || ""}</Text>
              </View>
            </Pressable>
            {isExpanded && skill.content && (
              <View style={styles.skillContent}>
                <Text style={styles.skillContentText}>{skill.content}</Text>
              </View>
            )}
          </View>
        );
      })}
    </>
  );

  const renderFormPart2 = () => (
    <>
      {/* Task Source */}
      <CtrlRow label="Task Source">
        <View style={styles.pillRow}>
          {TASK_SOURCES.map((ts) => (
            <Pressable
              key={ts}
              style={[styles.pill, taskSource === ts && styles.pillActive]}
              onPress={() => setTaskSource(ts)}
              testID={`control-plane-task-source-pill-${ts}`}
            >
              <Text style={[styles.pillText, taskSource === ts && styles.pillTextActive]}>{ts}</Text>
            </Pressable>
          ))}
        </View>
      </CtrlRow>

      {taskSource !== "none" && (
        <CtrlRow label="Task Source Folder">
          <View style={styles.inputRow}>
            <TextInput
              style={[styles.input, styles.mono, { flex: 1 }]}
              value={taskPath}
              onChangeText={setTaskPath}
              placeholder="./tasks"
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
              testID="control-plane-task-source-folder-input"
            />
            <Pressable
              style={styles.browseBtn}
              onPress={handleBrowseTaskDir}
              testID="control-plane-task-source-folder-browse-button"
            >
              <Text style={styles.browseBtnText}>BROWSE</Text>
            </Pressable>
          </View>
        </CtrlRow>
      )}

      {/* Run Without Tasks */}
      <View style={styles.toggleRow}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text style={styles.label}>Run Without Tasks</Text>
            <InfoTip text="If active, the agent runs prompt-only cycle even if the tracker has no tasks. Requires prompt instruction field to be set. Agent specific." />
          </View>
          <Text style={styles.mini}>Autonomous prompt-only cycle</Text>
        </View>
        <Switch
          value={runWithoutTasks}
          onValueChange={setRunWithoutTasks}
          trackColor={{ false: "rgba(255,255,255,0.1)", true: "rgba(129,236,255,0.3)" }}
          thumbColor={runWithoutTasks ? Color.accent : Color.textSecondary}
          testID="control-plane-run-without-tasks-switch"
        />
      </View>

      {/* Prompt File path display */}
      <View style={styles.field}>
        <View style={styles.rowHead}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text style={styles.label}>Prompt File</Text>
            <InfoTip text="Path to prompt file for selected agent." />
          </View>
        </View>
        <Text style={styles.promptPath}>{promptFilePath}</Text>
      </View>

      {/* Agent Docs */}
      <View style={styles.field}>
        <View style={styles.rowHead}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text style={styles.label}>Agent Docs (AGENTS.md)</Text>
            <InfoTip text="Agent documentation file path." />
          </View>
          <Pressable
            style={styles.editorBtn}
            onPress={() =>
              openModal(ModalType.PromptEditor, {
                text: agentDocs,
                path: "AGENTS.md",
                id: selectedId,
                onSave: (val: string) => setAgentDocs_(val),
              })
            }
            testID="control-plane-agent-docs-editor-button"
          >
            <Text style={styles.editorBtnText}>✎ EDITOR</Text>
          </Pressable>
        </View>
        <TextInput
          style={[styles.textarea, styles.mono]}
          value={agentDocs}
          onChangeText={setAgentDocs_}
          placeholder="AGENTS.md content..."
          placeholderTextColor="#4A5568"
          multiline
          numberOfLines={3}
          testID="control-plane-agent-docs-input"
        />
      </View>

      {/* Prompt Instruction */}
      <View style={styles.field}>
        <View style={styles.rowHead}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text style={styles.label}>Prompt Instruction</Text>
          </View>
          <Pressable
            style={styles.editorBtn}
            onPress={() =>
              openModal(ModalType.PromptEditor, {
                text: promptInstruction,
                path: "Prompt Instruction",
                id: selectedId,
                onSave: (val: string) => setPromptInstruction(val),
              })
            }
            testID="control-plane-prompt-instruction-editor-button"
          >
            <Text style={styles.editorBtnText}>✎ EDITOR</Text>
          </Pressable>
        </View>
        <TextInput
          style={[styles.textarea, styles.mono]}
          value={promptInstruction}
          onChangeText={setPromptInstruction}
          placeholder="Prompt summary..."
          placeholderTextColor="#4A5568"
          multiline
          numberOfLines={3}
          testID="control-plane-prompt-instruction-input"
        />
      </View>

      {/* Skills */}
      <View style={styles.field}>
        <View style={styles.rowHead}>
          <Text style={styles.label}>Skills</Text>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Pressable
              style={styles.editorBtn}
              onPress={() => setShowSkillForm((v) => !v)}
              testID="control-plane-skills-new-button"
            >
              <Text style={styles.editorBtnText}>+ NEW</Text>
            </Pressable>
            <Pressable style={styles.editorBtn} onPress={loadSkills} testID="control-plane-skills-refresh-button">
              <Text style={styles.editorBtnText}>↺ REFRESH</Text>
            </Pressable>
          </View>
        </View>
        {showSkillForm ? (
          <View style={styles.skillForm}>
            <TextInput
              style={[styles.input, styles.mono]}
              value={skillName}
              onChangeText={setSkillName}
              placeholder="skill-name"
              placeholderTextColor="#4A5568"
              autoCapitalize="none"
              testID="control-plane-skill-name-input"
            />
            <TextInput
              style={styles.input}
              value={skillDesc}
              onChangeText={setSkillDesc}
              placeholder="Short description"
              placeholderTextColor="#4A5568"
              testID="control-plane-skill-description-input"
            />
            <TextInput
              style={[styles.input, styles.textarea, styles.mono]}
              value={skillContent}
              onChangeText={setSkillContent}
              placeholder="Skill instructions (SKILL.md body)..."
              placeholderTextColor="#4A5568"
              multiline
              numberOfLines={5}
              testID="control-plane-skill-content-input"
            />
            <Pressable style={styles.editorBtn} onPress={handleCreateSkill} testID="control-plane-skill-create-button">
              <Text style={styles.editorBtnText}>CREATE SKILL</Text>
            </Pressable>
          </View>
        ) : null}
        {isDesktop ? (
          <ScrollView
            style={styles.skillsList}
            contentContainerStyle={styles.skillsListContent}
            nestedScrollEnabled
            showsVerticalScrollIndicator={true}
          >
            {renderSkillsContent()}
          </ScrollView>
        ) : (
          <ScrollView
            style={[styles.skillsList, { maxHeight: 200 }]}
            contentContainerStyle={styles.skillsListContent}
            nestedScrollEnabled
            showsVerticalScrollIndicator={true}
          >
            {renderSkillsContent()}
          </ScrollView>
        )}
        <Text style={styles.mini}>
          Discovered from $CWD/.agents/skills, $REPO_ROOT/.agents/skills, and ~/.agents/skills.
        </Text>
      </View>

      {/* Status Message & Actions (Desktop only here, rendered separately on mobile) */}
      {isDesktop && renderFormActions()}
    </>
  );

  const renderFormActions = () => (
    <View style={{ marginTop: 12 }}>
      {/* Status Message */}
      {statusMsg && (
        <View
          style={[styles.statusBox, { borderColor: statusMsg.ok ? "rgba(16,185,129,0.3)" : "rgba(255,113,108,0.3)" }]}
        >
          <Text style={[styles.statusText, { color: statusMsg.ok ? Color.success : Color.error }]}>
            {statusMsg.text}
          </Text>
        </View>
      )}

      {/* Action Buttons */}
      <View style={styles.formActions}>
        <Pressable style={styles.saveBtn} onPress={handleSave} disabled={saving} testID="control-plane-save-button">
          {saving ? (
            <ActivityIndicator size="small" color={Color.bg} />
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <SaveIcon size={12} color={Color.bg} />
              <Text style={styles.saveBtnText}>SAVE</Text>
            </View>
          )}
        </Pressable>
        {selectedId && (
          <>
            <Pressable style={styles.dupBtn} onPress={handleDuplicate} testID="control-plane-duplicate-button">
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <DuplicateIcon size={11} color={Color.textTertiary} />
                <Text style={styles.dupBtnText}>DUPLICATE</Text>
              </View>
            </Pressable>
            <Pressable
              style={styles.delBtn}
              onPress={handleDelete}
              disabled={saving}
              testID="control-plane-delete-button"
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <TrashIcon size={12} color={Color.error} />
                <Text style={styles.delBtnText}>DELETE</Text>
              </View>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );

  if (isDesktop) {
    return (
      <View style={{ flex: 1, padding: 14 }}>
        <InfoBanner title={t("infoBanners.controlPlane.title")} desc={t("infoBanners.controlPlane.desc")} />
        <View style={[styles.ctrlGrid, { marginTop: 8 }]}>
          {/* ─── COL 1: Agent List ─── */}
          <View style={styles.col1}>
            <View style={styles.colActions}>
              <Pressable style={styles.btnPrimary} onPress={resetForm} testID="control-plane-new-button">
                <Text style={styles.btnPrimaryText}>+ NEW</Text>
              </Pressable>
              <Pressable style={styles.btnSecondary} onPress={fetchLatestAgents} testID="control-plane-refresh-button">
                <Text style={styles.btnSecondaryText}>↺ REFRESH</Text>
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
              {agents.length === 0 && <Text style={styles.emptyHint}>No agents configured.</Text>}
              {agents.map((a) => {
                const isSelected = selectedId === a.id;
                const state = agentStates.get(a.id);
                const active = state?.active || false;
                return (
                  <Pressable
                    key={a.id}
                    style={[styles.agentRow, isSelected && styles.agentRowActive]}
                    onPress={() => handleSelectAgent(a.id)}
                    testID={`control-plane-agent-list-item-${a.id}`}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.agentName} numberOfLines={1}>
                        {a.id}
                      </Text>
                      <Text style={styles.agentSub} numberOfLines={1}>
                        {a.role || "Agent"}
                      </Text>
                    </View>
                    <View style={[styles.dot, { backgroundColor: active ? Color.success : Color.textSecondary }]} />
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* ─── COL 2: Form Fields Part 1 ─── */}
          <ScrollView
            style={styles.col2}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 32 }}
            nestedScrollEnabled
          >
            {renderFormPart1()}
          </ScrollView>

          {/* ─── COL 3: Form Fields Part 2 ─── */}
          <ScrollView
            style={styles.col3}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 32 }}
            nestedScrollEnabled
          >
            {renderFormPart2()}
          </ScrollView>
        </View>
      </View>
    );
  }

  // Mobile Layout
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 14, paddingBottom: 40 }}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <InfoBanner title={t("infoBanners.controlPlane.title")} desc={t("infoBanners.controlPlane.desc")} />
      {/* Sleek Tab Bar */}
      <View style={styles.mobileTabBar}>
        <Pressable
          style={[styles.mobileTabButton, mobileTab === "agents" && styles.mobileTabButtonActive]}
          onPress={() => setMobileTab("agents")}
          testID="control-plane-mobile-tab-agents-button"
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <TerminalIcon size={12} color={mobileTab === "agents" ? Color.accent : Color.textMuted} />
            <Text style={[styles.mobileTabButtonText, mobileTab === "agents" && styles.mobileTabButtonTextActive]}>
              AGENTS
            </Text>
          </View>
        </Pressable>
        <Pressable
          style={[styles.mobileTabButton, mobileTab === "config" && styles.mobileTabButtonActive]}
          onPress={() => setMobileTab("config")}
          testID="control-plane-mobile-tab-config-button"
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <GearIcon size={12} color={mobileTab === "config" ? Color.accent : Color.textMuted} />
            <Text style={[styles.mobileTabButtonText, mobileTab === "config" && styles.mobileTabButtonTextActive]}>
              CONFIG
            </Text>
          </View>
        </Pressable>
        <Pressable
          style={[styles.mobileTabButton, mobileTab === "engine" && styles.mobileTabButtonActive]}
          onPress={() => setMobileTab("engine")}
          testID="control-plane-mobile-tab-engine-button"
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <LightningIcon size={12} color={mobileTab === "engine" ? Color.accent : Color.textMuted} />
            <Text style={[styles.mobileTabButtonText, mobileTab === "engine" && styles.mobileTabButtonTextActive]}>
              ENGINE
            </Text>
          </View>
        </Pressable>
      </View>

      <View style={styles.ctrlGridMobile}>
        {mobileTab === "agents" && (
          <>
            {/* Agent List Actions */}
            <View style={[styles.colActions, { marginBottom: 12 }]}>
              <Pressable
                style={styles.btnPrimary}
                onPress={() => {
                  resetForm();
                  setMobileTab("config");
                }}
                testID="control-plane-mobile-new-button"
              >
                <Text style={styles.btnPrimaryText}>+ NEW</Text>
              </Pressable>
              <Pressable
                style={styles.btnSecondary}
                onPress={fetchLatestAgents}
                testID="control-plane-mobile-refresh-button"
              >
                <Text style={styles.btnSecondaryText}>↺ REFRESH</Text>
              </Pressable>
            </View>

            {/* Agent List */}
            <View style={{ marginBottom: 16 }}>
              {agents.map((a) => {
                const isSelected = selectedId === a.id;
                const state = agentStates.get(a.id);
                const active = state?.active || false;
                return (
                  <Pressable
                    key={a.id}
                    style={[styles.agentRow, isSelected && styles.agentRowActive]}
                    onPress={() => {
                      handleSelectAgent(a.id);
                      setMobileTab("config"); // Switch to config on select
                    }}
                    testID={`control-plane-mobile-agent-list-item-${a.id}`}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.agentName} numberOfLines={1}>
                        {a.id}
                      </Text>
                      <Text style={styles.agentSub} numberOfLines={1}>
                        {a.role || "Agent"}
                      </Text>
                    </View>
                    <View style={[styles.dot, { backgroundColor: active ? Color.success : Color.textSecondary }]} />
                  </Pressable>
                );
              })}
            </View>
          </>
        )}

        {mobileTab === "config" && renderFormPart1()}
        {mobileTab === "engine" && renderFormPart2()}

        {/* Global Save Actions rendered at the bottom of the editing tab */}
        {mobileTab !== "agents" && renderFormActions()}
      </View>
    </ScrollView>
  );
}

function CtrlRow({ label, tooltipText, children }: { label: string; tooltipText?: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={styles.label}>{label}</Text>
        {tooltipText && <InfoTip text={tooltipText} />}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  ctrlGrid: {
    flex: 1,
    flexDirection: "row",
    minHeight: 0,
  },
  ctrlGridMobile: {
    flexDirection: "column",
    minHeight: 0,
  },
  col1: {
    flex: 0.5,
    padding: 14,
    borderRightWidth: 1,
    borderRightColor: "rgba(255,255,255,0.05)",
    ...Platform.select({
      web: {
        position: "sticky",
        top: 0,
        maxHeight: "100%",
      },
    }),
  },
  colFull: {
    width: "100%",
    flex: 0,
    borderRightWidth: 0,
    marginBottom: 16,
  },
  col2: {
    flex: 1.3,
    padding: 14,
    borderRightWidth: 1,
    borderRightColor: "rgba(255, 255, 255, 0.05)",
  },
  col3: {
    flex: 1.3,
    padding: 14,
  },
  colActions: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 12,
  },
  btnPrimary: {
    flex: 1,
    backgroundColor: Color.accent,
    paddingVertical: 8,
    alignItems: "center",
    borderWidth: 1,
    borderColor: Color.accent,
  },
  btnPrimaryText: {
    color: Color.bg,
    fontSize: font.xs,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
  },
  btnSecondary: {
    flex: 1.3,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    paddingVertical: 8,
    alignItems: "center",
  },
  btnSecondaryText: {
    color: Color.textTertiary,
    fontSize: font.xs,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
  },
  emptyHint: {
    fontSize: font.xs,
    color: Color.textSecondary,
    textAlign: "center",
    marginTop: 16,
    fontFamily: FontFamily.mono,
  },
  agentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.04)",
    backgroundColor: Color.cardAlt,
    marginBottom: 5,
  },
  agentRowActive: {
    borderColor: Color.accent,
    backgroundColor: "rgba(129,236,255,0.06)",
  },
  agentName: {
    fontSize: font.mini,
    fontWeight: "700",
    color: Color.text,
    fontFamily: FontFamily.mono,
  },
  agentSub: { fontSize: font.xs, color: Color.textSecondary },
  dot: { width: 6, height: 6, borderRadius: 3 },

  // Fields
  field: {
    marginBottom: 14,
    gap: 4,
  },
  fieldInline: {
    gap: 4,
  },
  label: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    textTransform: "uppercase",
    letterSpacing: 1.2,
    marginBottom: 2,
  },
  input: {
    backgroundColor: Color.cardAlt,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.2)",
    color: Color.text,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: font.sm,
  },
  inputDisabled: {
    opacity: 0.6,
  },
  inputError: {
    borderColor: Color.error,
  },
  mono: {
    fontFamily: FontFamily.mono,
    fontSize: font.mini,
  },
  textarea: {
    backgroundColor: Color.cardAlt,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.2)",
    color: Color.text,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
    minHeight: 70,
    textAlignVertical: "top",
  },
  mini: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    marginTop: 4,
    lineHeight: 13,
  },
  fieldError: {
    fontSize: font.xs,
    color: Color.error,
    fontFamily: FontFamily.mono,
    marginTop: 2,
  },
  rowHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  docsLink: {
    fontSize: font.xs,
    color: Color.accent,
    fontFamily: FontFamily.mono,
  },
  editorBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.15)",
  },
  editorBtnText: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
  },
  promptPath: {
    fontSize: font.xs,
    color: Color.accent,
    fontFamily: FontFamily.mono,
    marginBottom: 4,
  },

  // Pills
  pillRow: {
    flexDirection: "row",
    gap: 5,
    flexWrap: "wrap",
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.2)",
    backgroundColor: Color.cardAlt,
  },
  pillActive: {
    borderColor: Color.accent,
    backgroundColor: "rgba(129,236,255,0.14)",
  },
  pillText: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    fontWeight: "600",
  },
  pillTextActive: {
    color: Color.accent,
    fontWeight: "600",
  },
  rowWithBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  cliBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  cliBadgeText: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
  },
  twoCol: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 8,
  },

  // Git
  gitContainer: {
    marginTop: 4,
    marginBottom: 14,
    padding: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(129,236,255,0.2)",
    backgroundColor: "rgba(23,32,44,0.3)",
  },
  gitHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 10,
  },
  gitHeaderText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.accent,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    fontFamily: FontFamily.mono,
  },
  gitActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 8,
  },
  btnGitSync: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.4)",
  },
  btnGitSyncText: {
    fontSize: font.xs,
    color: Color.accent,
    fontFamily: FontFamily.mono,
  },
  gitSyncStatus: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
  },
  gitToggleBtn: {
    marginBottom: 6,
    paddingVertical: 4,
  },
  gitToggleBtnText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.accent,
    fontFamily: FontFamily.mono,
    letterSpacing: 0.8,
  },

  // Toggle
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
    paddingVertical: 4,
  },

  // Skills
  skillForm: {
    gap: 6,
    marginBottom: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.15)",
    backgroundColor: "rgba(0,0,0,0.2)",
  },
  skillsList: {
    maxHeight: 260,
    backgroundColor: Color.input,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    paddingHorizontal: 8,
  },
  skillsListContent: {
    paddingVertical: 8,
    gap: 4,
  },
  skillsEmpty: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    textAlign: "center",
    paddingVertical: 8,
  },
  skillRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 6,
  },
  skillRowActive: {
    backgroundColor: "rgba(129,236,255,0.04)",
  },
  skillRowHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  skillChevron: {
    fontSize: font.xs,
    color: "#4A5568",
    marginLeft: 4,
  },
  skillContent: {
    padding: 10,
    backgroundColor: "rgba(0,0,0,0.25)",
    marginTop: 2,
    marginBottom: 4,
    borderWidth: 0.5,
    borderColor: "rgba(129,236,255,0.08)",
  },
  skillContentText: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    lineHeight: 14,
  },
  skillCheck: {
    width: 14,
    height: 14,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.2)",
    marginTop: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  skillCheckActive: {
    backgroundColor: Color.accent,
    borderColor: Color.accent,
  },
  skillCheckMark: {
    fontSize: font.xs,
    color: Color.bg,
    fontWeight: "700",
  },
  skillName: {
    fontSize: font.xs,
    color: Color.text,
    fontFamily: FontFamily.mono,
    fontWeight: "600",
  },
  skillNameActive: {
    color: Color.accent,
  },
  skillHint: {
    fontSize: font.xs,
    color: Color.textSecondary,
    marginTop: 1,
  },

  // Status
  statusBox: {
    padding: 8,
    borderWidth: 0.5,
    marginBottom: 10,
    backgroundColor: "rgba(0,0,0,0.2)",
  },
  statusText: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
  },

  // Actions
  formActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 14,
  },
  saveBtn: {
    flex: 1.5,
    backgroundColor: Color.accent,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: Color.accent,
  },
  saveBtnText: {
    color: Color.bg,
    fontSize: font.mini,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
  },
  dupBtn: {
    flex: 1.2,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  dupBtnText: {
    color: Color.textTertiary,
    fontSize: font.xs,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
  },
  delBtn: {
    flex: 1,
    backgroundColor: "rgba(255,113,108,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,113,108,0.2)",
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  delBtnText: {
    color: Color.error,
    fontSize: font.xs,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  browseBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "rgba(129,236,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.2)",
  },
  browseBtnText: {
    fontSize: font.xs,
    color: Color.accent,
    fontFamily: FontFamily.mono,
    fontWeight: "600",
  },
  suggestionsBox: {
    maxHeight: 185,
    backgroundColor: Color.input,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
    marginTop: 4,
    borderRadius: 4,
  },
  suggestionItem: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderBottomWidth: 0.5,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
  },
  suggestionText: {
    color: Color.text,
    fontSize: font.xs,
    fontFamily: FontFamily.sans,
    fontWeight: "600",
  },
  suggestionValue: {
    color: Color.textSecondary,
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
  },
  dirModalOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(8,15,24,0.85)",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 1000,
    padding: 16,
  },
  dirModalCard: {
    width: "100%",
    maxWidth: 500,
    backgroundColor: Color.cardAlt,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.3)",
    padding: 16,
    borderRadius: 4,
  },
  dirModalTitle: {
    fontSize: font.mini,
    fontWeight: "700",
    color: Color.accent,
    fontFamily: FontFamily.mono,
    marginBottom: 8,
  },
  dirModalPath: {
    fontSize: font.xs,
    color: Color.textTertiary,
    fontFamily: FontFamily.mono,
    backgroundColor: "#050C14",
    padding: 6,
    marginBottom: 12,
  },
  dirModalList: {
    maxHeight: 220,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    backgroundColor: Color.input,
    marginBottom: 14,
  },
  dirModalRow: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderBottomWidth: 0.5,
    borderBottomColor: "rgba(255,255,255,0.05)",
  },
  dirModalText: {
    fontSize: font.mini,
    color: Color.text,
    fontFamily: FontFamily.sans,
  },
  dirModalParentText: {
    fontSize: font.mini,
    color: Color.accent,
    fontFamily: FontFamily.sans,
  },
  dirModalEmpty: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    textAlign: "center",
    paddingVertical: 12,
  },
  dirModalActions: {
    flexDirection: "row",
    gap: 8,
  },
  dirModalSelectBtn: {
    flex: 1,
    backgroundColor: Color.accent,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  dirModalSelectBtnText: {
    color: Color.bg,
    fontSize: font.xs,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
  },
  dirModalCancelBtn: {
    flex: 1,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  dirModalCancelBtnText: {
    color: Color.textTertiary,
    fontSize: font.xs,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
  },
  mobileTabBar: {
    flexDirection: "row",
    backgroundColor: "#05090F",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.06)",
    marginBottom: 16,
  },
  mobileTabButton: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  mobileTabButtonActive: {
    borderBottomColor: Color.accent,
    backgroundColor: "rgba(129, 236, 255, 0.03)",
  },
  mobileTabButtonText: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontWeight: "700",
    letterSpacing: 1,
    fontFamily: FontFamily.mono,
  },
  mobileTabButtonTextActive: {
    color: Color.accent,
  },
});
