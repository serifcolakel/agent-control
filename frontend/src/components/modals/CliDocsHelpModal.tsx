import { useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { AnthropicIcon, CodeBracketsIcon, GithubIcon, LightningIcon, Lucide } from "@/components/icons/Icons";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";

interface CliDocsHelpModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

type TabType = "opencode" | "codex" | "claude" | "gemini" | "copilot";

interface DocContent {
  title: string;
  desc: string;
  defaultCmd: string;
  flags: Array<{ name: string; desc: string; example: string }>;
  examples: Array<{ title: string; cmd: string; usage: string }>;
  url: string;
}

const DOCS_DATA: Record<TabType, DocContent> = {
  opencode: {
    title: "OpenCode CLI Engine",
    desc: "OpenCode is the primary multi-agent orkestration CLI runtime designed for autonomous developer agent deployments. It supports native sandboxing, active session attachments, and strict execution isolation.",
    defaultCmd: "opencode task {prompt_file} --agent {agent_id} --session {session_id} --workspace ./",
    flags: [
      {
        name: "--agent <id>",
        desc: "Attaches a specific agent persona/ruleset configuration to the execution context.",
        example: "--agent dev-agent-v2",
      },
      {
        name: "--sandbox",
        desc: "Forces the CLI commands and script generations to execute in a secure isolated Docker container.",
        example: "--sandbox",
      },
      {
        name: "--session <id>",
        desc: "Binds the run outputs and interactive prompts to a session ID for live stream logging.",
        example: "--session sess_82f1bc20",
      },
      {
        name: "--workspace <dir>",
        desc: "Sets the directory path where file writes and reads will be restricted.",
        example: "--workspace ./src",
      },
      {
        name: "--cd <dir>",
        desc: "Changes the active directory inside the container prior to execution.",
        example: "--cd ./packages/core",
      },
      {
        name: "--env <K=V>",
        desc: "Passes custom environment variables to the sandbox process context.",
        example: "--env NODE_ENV=production",
      },
      {
        name: "--timeout <sec>",
        desc: "Enforces a hard limit on task duration to prevent running infinite loops.",
        example: "--timeout 600",
      },
    ],
    examples: [
      {
        title: "Standard Agent Task",
        cmd: "opencode task {prompt_file} --agent refactor-bot --session {session_id}",
        usage: "Use this template for basic code modifications and analysis.",
      },
      {
        title: "Secure Isolated Execution",
        cmd: "opencode task {prompt_file} --agent security-audit --sandbox --workspace ./core --cd ./core/api",
        usage: "Recommended for reviewing untrusted code changes or running system level tests.",
      },
    ],
    url: "https://opencode.ai/docs/cli/",
  },
  codex: {
    title: "OpenAI Codex CLI Reference",
    desc: "Codex CLI handles automatic command generation, script refactoring, and code translations using OpenAI API backends.",
    defaultCmd: "codex run {prompt_file} --model code-davinci-002 --temperature 0.2",
    flags: [
      {
        name: "--model <name>",
        desc: "Specifies which Codex LLM engine model variant to target.",
        example: "--model code-davinci-002",
      },
      {
        name: "--temperature <val>",
        desc: "Controls LLM response randomness. Lower values provide deterministic code outputs.",
        example: "--temperature 0.0",
      },
      {
        name: "--max-tokens <num>",
        desc: "Sets the maximum length limit of generated code blocks.",
        example: "--max-tokens 2048",
      },
      {
        name: "--workdir <path>",
        desc: "Specifies the local directory context for parsing project files.",
        example: "--workdir /Users/serif/workspace",
      },
      {
        name: "--cd <path>",
        desc: "Navigates to a specific subdirectory prior to launching the query evaluation.",
        example: "--cd ./src/components",
      },
    ],
    examples: [
      {
        title: "Deterministic Refactoring",
        cmd: "codex run {prompt_file} --model gpt-4-coder --temperature 0.0 --cd ./src",
        usage: "Best for styling, formatting and strict syntax conversions.",
      },
    ],
    url: "https://platform.openai.com/docs/api-reference",
  },
  claude: {
    title: "Claude Code CLI Console",
    desc: "Claude Code CLI interacts directly with Anthropic's Claude models to complete complex structural refactorings and workspace terminal commands.",
    defaultCmd: "claude code --prompt-file {prompt_file} --non-interactive --yes",
    flags: [
      {
        name: "--prompt-file <path>",
        desc: "Provides path to the task instruction file.",
        example: "--prompt-file task.md",
      },
      {
        name: "--non-interactive",
        desc: "Prevents Claude from stopping and asking for human confirmation prompts.",
        example: "--non-interactive",
      },
      {
        name: "--yes",
        desc: "Automatically approves safety validations and file modifications.",
        example: "--yes",
      },
      {
        name: "--cd <dir>",
        desc: "Sets the target active directory context for executing terminal tools.",
        example: "--cd ./frontend",
      },
      {
        name: "--env-file <path>",
        desc: "Loads workspace credentials and configuration from a specific env file.",
        example: "--env-file .env.production",
      },
      {
        name: "--verbose",
        desc: "Enables detailed logging output for prompt sequences and token transactions.",
        example: "--verbose",
      },
    ],
    examples: [
      {
        title: "Automatic Headless Execution",
        cmd: "claude code --prompt-file {prompt_file} --non-interactive --yes --cd ./core",
        usage: "Mandatory configuration for background workers and daemon runners.",
      },
    ],
    url: "https://docs.anthropic.com/en/docs/agents-and-tools/claude-code",
  },
  gemini: {
    title: "Gemini CLI Controller",
    desc: "Gemini CLI accesses Google's Gemini models for code reasoning, documentation writing, and multimodal analyses.",
    defaultCmd: "gemini run {prompt_file} --output json --api-key $GEMINI_API_KEY",
    flags: [
      {
        name: "--output <format>",
        desc: "Sets output formatting style. Options: markdown, json, plain.",
        example: "--output json",
      },
      {
        name: "--api-key <key>",
        desc: "Overrides system API keys with task-specific credentials.",
        example: "--api-key AIzaSy...",
      },
      {
        name: "--cd <dir>",
        desc: "Changes workspace context directory prior to evaluation.",
        example: "--cd ./backend",
      },
      {
        name: "--system-instruction <file>",
        desc: "Loads system developer instructions and formatting restrictions from a file.",
        example: "--system-instruction system.txt",
      },
      {
        name: "--context-window <num>",
        desc: "Limits maximum context tokens loaded from git diff history.",
        example: "--context-window 16000",
      },
    ],
    examples: [
      {
        title: "Structured JSON Output",
        cmd: "gemini run {prompt_file} --output json --cd ./db",
        usage: "Useful for parsing results directly via parent scripting systems.",
      },
    ],
    url: "https://ai.google.dev/gemini-api/docs",
  },
  copilot: {
    title: "GitHub Copilot CLI",
    desc: "GitHub Copilot CLI helps explain commands, generate scripts, and perform VCS checkouts from within shell environments.",
    defaultCmd: 'gh copilot explain "{prompt_file}"',
    flags: [
      {
        name: "explain <query>",
        desc: "Returns a clear markdown explanation of a terminal command query.",
        example: 'gh copilot explain "tar -xzf archive.tar.gz"',
      },
      {
        name: "suggest <query>",
        desc: "Suggests shell commands to achieve a specific goal.",
        example: 'gh copilot suggest "find files larger than 100MB"',
      },
      {
        name: "--workdir <dir>",
        desc: "Specifies the target repository context directory.",
        example: "--workdir ./frontend",
      },
      {
        name: "--cd <dir>",
        desc: "Sets active command execution directory.",
        example: "--cd ./scripts",
      },
      {
        name: "--shell <name>",
        desc: "Customizes suggestions for specific terminal shell syntax (zsh, bash, fish).",
        example: "--shell zsh",
      },
    ],
    examples: [
      {
        title: "Explain Complex Commands",
        cmd: "gh copilot explain \"find . -name '*.go' | xargs grep 'http'\"",
        usage: "Helps users understand existing legacy CLI configurations.",
      },
    ],
    url: "https://github.com/github/gh-copilot",
  },
};

function getLocalizedDoc(tab: TabType): DocContent {
  const base = `cliDocs.${tab}`;
  const raw = DOCS_DATA[tab] || DOCS_DATA.opencode;
  return {
    title: t(`${base}.title`),
    desc: t(`${base}.desc`),
    defaultCmd: t(`${base}.defaultCmd`),
    flags: raw.flags.map((_, i) => ({
      name: t(`${base}.flags.${i}.name`),
      desc: t(`${base}.flags.${i}.desc`),
      example: t(`${base}.flags.${i}.example`),
    })),
    examples: raw.examples.map((_, i) => ({
      title: t(`${base}.examples.${i}.title`),
      cmd: t(`${base}.examples.${i}.cmd`),
      usage: t(`${base}.examples.${i}.usage`),
    })),
    url: raw.url,
  };
}

export default function CliDocsHelpModal({ data }: CliDocsHelpModalProps) {
  const initialTool = String(data.currentTool || "opencode") as TabType;
  const [activeTab, setActiveTab] = useState<TabType>(initialTool);

  const doc = getLocalizedDoc(activeTab);

  const getTabIcon = (tab: TabType, active: boolean) => {
    const color = active ? Color.accent : Color.textSecondary;
    if (tab === "codex") return <CodeBracketsIcon size={11} color={color} />;
    if (tab === "claude") return <AnthropicIcon size={11} color={color} />;
    if (tab === "gemini") return <LightningIcon size={11} color={color} />;
    if (tab === "opencode") return <LightningIcon size={11} color={color} />;
    if (tab === "copilot") return <GithubIcon size={11} color={color} />;
    return null;
  };

  return (
    <View style={styles.container}>
      {/* Horizontal Tabs (Sticky at top) */}
      <View style={styles.tabBar}>
        {(Object.keys(DOCS_DATA) as TabType[]).map((tab) => (
          <Pressable
            key={tab}
            style={[styles.tab, activeTab === tab && styles.tabActive]}
            onPress={() => setActiveTab(tab)}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              {getTabIcon(tab, activeTab === tab)}
              <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>
                {t(`cliDocs.tabs.${tab}`)}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.scrollBody}
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        {/* Main Info */}
        <View style={styles.infoBox}>
          <View style={styles.infoHeader}>
            <Text style={styles.title}>{doc.title}</Text>
            {doc.url ? (
              <Pressable onPress={() => Linking.openURL(doc.url).catch(() => {})} style={styles.urlLink}>
                <Text style={styles.urlLinkText}>{t("cliDocs.officialRef")}</Text>
                <Lucide name="external-link" size={10} color={Color.accent} />
              </Pressable>
            ) : null}
          </View>
          <Text style={styles.desc}>{doc.desc}</Text>
        </View>

        {/* Template Card */}
        <Text style={styles.sectionTitle}>{t("cliDocs.sectionTitles.defaultTemplate")}</Text>
        <View style={styles.cmdCard}>
          <Text style={styles.cmdText}>{doc.defaultCmd}</Text>
        </View>

        {/* Flags List */}
        <Text style={styles.sectionTitle}>{t("cliDocs.sectionTitles.flags")}</Text>
        <View style={styles.flagsBox}>
          {doc.flags.map((flag) => (
            <View key={flag.name} style={styles.flagRow}>
              <View style={styles.flagHeader}>
                <Text style={styles.flagName}>{flag.name}</Text>
                <Text style={styles.flagExample}>{flag.example}</Text>
              </View>
              <Text style={styles.flagDesc}>{flag.desc}</Text>
            </View>
          ))}
        </View>

        {/* Examples Section */}
        <Text style={styles.sectionTitle}>{t("cliDocs.sectionTitles.usagePatterns")}</Text>
        {doc.examples.map((ex, i) => (
          <View key={`${ex.title}-${i}`} style={styles.exCard}>
            <Text style={styles.exTitle}>{ex.title}</Text>
            <View style={styles.cmdCardSmall}>
              <Text style={styles.cmdTextSmall}>{ex.cmd}</Text>
            </View>
            <Text style={styles.exUsage}>{ex.usage}</Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  scrollBody: {
    flex: 1,
    marginTop: 8,
  },
  tabBar: {
    flexDirection: "row",
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
    paddingBottom: 10,
    flexWrap: "wrap",
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: Color.bg,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.08)",
  },
  tabActive: {
    borderColor: Color.accent,
    backgroundColor: "rgba(129, 236, 255, 0.05)",
  },
  tabText: {
    color: Color.textSecondary,
    fontSize: font.xs,
    fontWeight: "600",
    fontFamily: FontFamily.mono,
  },
  tabTextActive: {
    color: Color.accent,
    fontWeight: "600",
  },
  infoBox: {
    marginBottom: 16,
  },
  infoHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
    flexWrap: "wrap",
    gap: 8,
  },
  urlLink: {
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    backgroundColor: "rgba(129, 236, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
  },
  urlLinkText: {
    color: Color.accent,
    fontSize: font.xs,
    fontWeight: "600",
    fontFamily: FontFamily.mono,
  },
  title: {
    color: Color.accent,
    fontSize: font.md,
    fontWeight: "bold",
    fontFamily: FontFamily.mono,
  },
  desc: {
    color: Color.textSecondary,
    fontSize: font.sm,
    lineHeight: 20,
  },
  sectionTitle: {
    color: Color.text,
    fontSize: font.sm,
    fontWeight: "bold",
    fontFamily: FontFamily.mono,
    marginTop: 16,
    marginBottom: 8,
  },
  cmdCard: {
    backgroundColor: "rgba(0,0,0,0.25)",
    borderColor: "rgba(129, 236, 255, 0.12)",
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
  },
  cmdText: {
    color: "#2ecc71",
    fontFamily: FontFamily.mono,
    fontSize: font.sm,
  },
  flagsBox: {
    backgroundColor: Color.bg,
    borderColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    gap: 12,
    marginBottom: 16,
  },
  flagRow: {
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.02)",
    paddingBottom: 8,
  },
  flagHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  flagName: {
    color: Color.accent,
    fontFamily: FontFamily.mono,
    fontSize: font.xs,
    fontWeight: "bold",
  },
  flagExample: {
    color: "rgba(255,255,255,0.3)",
    fontFamily: FontFamily.mono,
    fontSize: font.mini,
  },
  flagDesc: {
    color: Color.textSecondary,
    fontSize: font.xs,
    lineHeight: 16,
  },
  exCard: {
    backgroundColor: Color.bg,
    borderColor: "rgba(129, 236, 255, 0.05)",
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
    gap: 6,
  },
  exTitle: {
    color: Color.text,
    fontSize: font.xs,
    fontWeight: "bold",
  },
  cmdCardSmall: {
    backgroundColor: "rgba(0,0,0,0.15)",
    padding: 8,
    borderRadius: 6,
  },
  cmdTextSmall: {
    color: "#2ecc71",
    fontFamily: FontFamily.mono,
    fontSize: font.xs,
  },
  exUsage: {
    color: Color.textSecondary,
    fontSize: font.xs,
  },
});
