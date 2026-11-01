import { openBrowserAsync, WebBrowserPresentationStyle } from "expo-web-browser";
import { useState } from "react";
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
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
    title: "OpenCode CLI",
    desc: "OpenCode is an open-source AI coding agent for the terminal. Agent Control drives it through the non-interactive `run` command.",
    defaultCmd: 'cat "{prompt_file}" | opencode run --auto',
    flags: [
      {
        name: "--model, -m <provider/model>",
        desc: "Selects the model to use, in provider/model form.",
        example: "-m anthropic/claude-sonnet-4",
      },
      {
        name: "--agent <name>",
        desc: "Uses a global agent by name. The name matches a file in ~/.config/opencode/agents/<name>.md.",
        example: "--agent fe-developer-agent",
      },
      {
        name: "--session, -s <id>",
        desc: "Continues an existing session by ID.",
        example: "-s ses_82f1bc20",
      },
      {
        name: "--format <default|json>",
        desc: "Output format; use json for machine-readable events.",
        example: "--format json",
      },
      {
        name: "--file, -f <path>",
        desc: "Attaches one or more files to the message.",
        example: "-f src/app.ts",
      },
      {
        name: "--dir <path>",
        desc: "Runs the command in the given working directory.",
        example: "--dir ./core",
      },
      {
        name: "--auto",
        desc: "Auto-approves permissions that are not explicitly denied.",
        example: "--auto",
      },
    ],
    examples: [
      {
        title: "Non-interactive Run",
        cmd: "cat prompt.md | opencode run --auto",
        usage: "Standard headless invocation used by the agent runner.",
      },
      {
        title: "Explicit Model and Directory",
        cmd: 'opencode run -m opencode/gpt-5 --dir ./core "Fix the failing tests"',
        usage: "Runs in a specific workspace with an explicitly selected model.",
      },
    ],
    url: "https://opencode.ai/docs/cli/",
  },
  codex: {
    title: "OpenAI Codex CLI",
    desc: "Codex CLI is OpenAI's local coding agent. `codex exec` runs a prompt non-interactively and exits.",
    defaultCmd:
      'cat "{prompt_file}" | codex exec --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -',
    flags: [
      {
        name: "--model, -m <name>",
        desc: "Selects the model, for example gpt-5-codex.",
        example: "-m gpt-5-codex",
      },
      {
        name: "--sandbox <mode>",
        desc: "Sandbox policy: read-only, workspace-write, or danger-full-access.",
        example: "--sandbox workspace-write",
      },
      {
        name: "--cd, -C <dir>",
        desc: "Sets the working directory before running.",
        example: "--cd ./core",
      },
      {
        name: "--json",
        desc: "Emits newline-delimited JSON events instead of formatted text.",
        example: "--json",
      },
      {
        name: "--dangerously-bypass-approvals-and-sandbox",
        desc: "Skips all approval prompts and sandboxing. Use only in trusted environments.",
        example: "--dangerously-bypass-approvals-and-sandbox",
      },
    ],
    examples: [
      {
        title: "Headless Execution",
        cmd: "cat prompt.md | codex exec --sandbox workspace-write -",
        usage: "Runs the prompt in a writable sandbox without interaction.",
      },
    ],
    url: "https://developers.openai.com/codex/cli",
  },
  claude: {
    title: "Claude Code CLI",
    desc: "Claude Code is Anthropic's terminal agent. `-p/--print` runs a prompt and exits without the interactive UI.",
    defaultCmd: 'cat "{prompt_file}" | claude --print --dangerously-skip-permissions',
    flags: [
      {
        name: "--print, -p",
        desc: "Runs non-interactively and prints the result.",
        example: "--print",
      },
      {
        name: "--model <name>",
        desc: "Chooses the model (e.g. sonnet, opus, or a full model ID).",
        example: "--model sonnet",
      },
      {
        name: "--dangerously-skip-permissions",
        desc: "Bypasses all permission checks. Use only in trusted sandboxes.",
        example: "--dangerously-skip-permissions",
      },
      {
        name: "--output-format <text|json|stream-json>",
        desc: "Controls the output encoding.",
        example: "--output-format json",
      },
      {
        name: "--add-dir <dir>",
        desc: "Grants access to an additional directory.",
        example: "--add-dir ./core",
      },
      {
        name: "--continue, -c",
        desc: "Continues the most recent conversation.",
        example: "--continue",
      },
    ],
    examples: [
      {
        title: "Headless Prompt",
        cmd: "cat prompt.md | claude -p --dangerously-skip-permissions",
        usage: "The standard non-interactive invocation used by Agent Control.",
      },
    ],
    url: "https://code.claude.com/docs/en/cli-reference",
  },
  gemini: {
    title: "Gemini CLI",
    desc: "Gemini CLI is Google's open-source terminal agent. `-p/--prompt` runs a prompt non-interactively.",
    defaultCmd: 'cat "{prompt_file}" | gemini -m gemini-2.5-pro',
    flags: [
      {
        name: "--prompt, -p <text>",
        desc: "Runs non-interactively with the given prompt.",
        example: '-p "Explain this repository"',
      },
      {
        name: "--model, -m <name>",
        desc: "Selects the Gemini model.",
        example: "-m gemini-2.5-pro",
      },
      {
        name: "--yolo",
        desc: "Auto-approves all tool actions. Use with care.",
        example: "--yolo",
      },
      {
        name: "--output-format <text|json>",
        desc: "Sets the output format.",
        example: "--output-format json",
      },
      {
        name: "--include-directories <dirs>",
        desc: "Adds extra directories to the workspace context.",
        example: "--include-directories ./core,./frontend",
      },
    ],
    examples: [
      {
        title: "Headless With Model",
        cmd: "cat prompt.md | gemini -m gemini-2.5-pro --yolo",
        usage: "Runs the task automatically with the selected model.",
      },
    ],
    url: "https://github.com/google-gemini/gemini-cli",
  },
  copilot: {
    title: "GitHub Copilot CLI",
    desc: "GitHub Copilot CLI runs Copilot in your terminal. The modern `copilot` binary replaces the deprecated `gh copilot` extension.",
    defaultCmd: 'copilot -p "$(cat {prompt_file})" --allow-all-tools',
    flags: [
      {
        name: "--prompt, -p <text>",
        desc: "Runs a single prompt non-interactively and exits.",
        example: '-p "Explain this repository"',
      },
      {
        name: "--allow-all-tools",
        desc: "Allows the agent to use all tools without confirmation.",
        example: "--allow-all-tools",
      },
      {
        name: "--model <name>",
        desc: "Chooses the model, e.g. claude-sonnet-4.5 or gpt-5.",
        example: "--model gpt-5",
      },
      {
        name: "--continue, -c",
        desc: "Continues the most recent session.",
        example: "--continue",
      },
      {
        name: "--add-dir <dir>",
        desc: "Adds a directory to the agent's accessible workspace.",
        example: "--add-dir ./frontend",
      },
    ],
    examples: [
      {
        title: "Headless Prompt",
        cmd: 'copilot -p "Fix the failing tests" --allow-all-tools',
        usage: "Runs a task automatically without entering the interactive UI.",
      },
    ],
    url: "https://github.com/github/copilot-cli",
  },
};

function getLocalizedDoc(tab: TabType): DocContent {
  const base = `cliDocs.${tab}`;
  const raw = DOCS_DATA[tab] || DOCS_DATA.opencode;
  return {
    title: t(`${base}.title`),
    desc: t(`${base}.desc`),
    defaultCmd: t(`${base}.defaultCmd`),
    flags: raw.flags.map((flag, i) => ({
      name: t(`${base}.flags.${i}.name`) || flag.name,
      desc: t(`${base}.flags.${i}.desc`) || flag.desc,
      example: t(`${base}.flags.${i}.example`) || flag.example,
    })),
    examples: raw.examples.map((ex, i) => ({
      title: t(`${base}.examples.${i}.title`) || ex.title,
      cmd: t(`${base}.examples.${i}.cmd`) || ex.cmd,
      usage: t(`${base}.examples.${i}.usage`) || ex.usage,
    })),
    url: raw.url,
  };
}

export default function CliDocsHelpModal({ data }: CliDocsHelpModalProps) {
  const initialTool = String(data.currentTool || "opencode") as TabType;
  const [activeTab, setActiveTab] = useState<TabType>(initialTool);

  const doc = getLocalizedDoc(activeTab);

  const openReference = async () => {
    if (!doc.url) return;
    try {
      if (Platform.OS === "web") {
        await Linking.openURL(doc.url);
      } else {
        await openBrowserAsync(doc.url, {
          presentationStyle: WebBrowserPresentationStyle.AUTOMATIC,
        });
      }
    } catch {}
  };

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
              <Pressable onPress={openReference} style={styles.urlLink} testID="cli-docs-official-ref">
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
              </View>
              <Text style={styles.flagDesc}>{flag.desc}</Text>
              {flag.example ? (
                <View style={styles.flagExampleBox}>
                  <Text style={styles.flagExample}>e.g. {flag.example}</Text>
                </View>
              ) : null}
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
  flagExampleBox: {
    marginTop: 5,
    alignSelf: "flex-start",
    backgroundColor: "rgba(129, 236, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.18)",
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  flagExample: {
    color: Color.accent,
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
