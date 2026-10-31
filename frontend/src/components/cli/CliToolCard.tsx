import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { ChartBarsIcon, DocumentIcon, GitBranchIcon, GithubIcon, LightningIcon } from "@/components/icons/Icons";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import type { ToolStatus } from "@/types";

interface CliToolCardProps {
  tool: ToolStatus;
  installing?: boolean;
  settingUp?: boolean;
  disabled?: boolean;
  onInstall?: (toolId: string) => void;
  onSetup?: (toolId: string) => void;
  showSetup?: boolean;
  testIDPrefix?: string;
  variant?: "panel" | "modal";
}

const AI_TOOLS = new Set(["opencode", "codex", "claude", "gemini", "copilot"]);

function ToolIcon({ id, color }: { id: string; color: string }) {
  if (id === "gh") return <GithubIcon size={16} color={color} />;
  if (id === "glab") return <GitBranchIcon size={16} color={color} />;
  if (id === "codebase-memory-mcp") return <ChartBarsIcon size={16} color={color} />;
  if (AI_TOOLS.has(id)) return <LightningIcon size={16} color={color} />;
  return <DocumentIcon size={16} color={color} />;
}

export default function CliToolCard({
  tool,
  installing = false,
  settingUp = false,
  disabled = false,
  onInstall,
  onSetup,
  showSetup = false,
  testIDPrefix = "cli-tool",
  variant = "panel",
}: CliToolCardProps) {
  const [showInfo, setShowInfo] = useState(false);
  const infoText = tool.help || tool.install_command || tool.name || tool.id;
  const canSetup = showSetup && tool.has_setup && !!onSetup;

  const infoButton = (
    <Pressable
      onPress={() => setShowInfo((v) => !v)}
      style={[styles.infoBtn, showInfo && styles.infoBtnActive]}
      hitSlop={8}
      testID={`${testIDPrefix}-info-${tool.id}`}
    >
      <Text style={styles.infoBtnText}>?</Text>
    </Pressable>
  );

  const infoBox = showInfo ? (
    <View style={styles.infoBox}>
      <Text style={styles.infoText}>{infoText}</Text>
      {tool.install_command ? (
        <Text style={styles.infoCmd} numberOfLines={3}>
          {tool.install_command}
        </Text>
      ) : null}
      {tool.has_setup && tool.setup_commands?.length ? (
        <Text style={styles.infoCmd} numberOfLines={3}>
          {tool.setup_commands.join(" · ")}
        </Text>
      ) : null}
    </View>
  ) : null;

  const action = tool.installed ? (
    canSetup ? (
      <Pressable
        style={({ pressed }) => [
          styles.setupBtn,
          pressed && { opacity: 0.8 },
          (settingUp || disabled) && { opacity: 0.5 },
        ]}
        onPress={() => onSetup?.(tool.id)}
        disabled={settingUp || disabled}
        testID={`${testIDPrefix}-setup-${tool.id}`}
      >
        {settingUp ? (
          <ActivityIndicator size="small" color={Color.success} />
        ) : (
          <Text style={styles.setupText}>{t("cliTools.setup")}</Text>
        )}
      </Pressable>
    ) : (
      <View style={styles.ok}>
        <Text style={styles.okIcon}>✓</Text>
        <Text style={styles.okLabel}>{t("cliTools.installed")}</Text>
      </View>
    )
  ) : (
    <Pressable
      style={({ pressed }) => [
        styles.installBtn,
        pressed && { opacity: 0.8 },
        (installing || disabled) && { opacity: 0.5 },
      ]}
      onPress={() => onInstall?.(tool.id)}
      disabled={installing || disabled}
      testID={`${testIDPrefix}-install-${tool.id}`}
    >
      {installing ? (
        <ActivityIndicator size="small" color={Color.accent} />
      ) : (
        <Text style={styles.installText}>{t("leftPanel.install")}</Text>
      )}
    </Pressable>
  );

  return (
    <View style={[styles.card, variant === "modal" ? styles.cardModal : styles.cardPanel]}>
      <View style={styles.headerRow}>
        <View style={styles.iconWrap}>
          <ToolIcon id={tool.id} color={tool.installed ? Color.accent : Color.textSecondary} />
        </View>
        <Text style={styles.name} numberOfLines={1}>
          {tool.name || tool.id}
        </Text>
        {infoButton}
      </View>

      {infoBox}

      <View style={styles.bottomRow}>{action}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    minWidth: 0,
    backgroundColor: "rgba(0, 0, 0, 0.18)",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.08)",
    borderRadius: 10,
    padding: 10,
    gap: 6,
  },
  cardPanel: {
    flexBasis: "47%",
    flexGrow: 1,
  },
  cardModal: {
    flexBasis: "30%",
    flexGrow: 1,
    minWidth: 150,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(129, 236, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.12)",
  },
  infoBtn: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  infoBtnActive: {
    borderColor: Color.accent,
    backgroundColor: "rgba(129, 236, 255, 0.12)",
  },
  infoBtnText: {
    fontSize: font.mini,
    fontWeight: "700",
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
  },
  name: {
    flex: 1,
    minWidth: 0,
    fontSize: font.xs,
    fontWeight: "600",
    color: Color.text,
    fontFamily: FontFamily.mono,
  },
  infoBox: {
    backgroundColor: "rgba(8, 15, 24, 0.9)",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.16)",
    borderRadius: 6,
    padding: 6,
    gap: 4,
  },
  infoText: {
    fontSize: font.mini,
    color: Color.textSecondary,
    lineHeight: font.mini * 1.5,
  },
  infoCmd: {
    fontSize: font.mini,
    color: Color.accent,
    fontFamily: FontFamily.mono,
  },
  bottomRow: {
    marginTop: "auto",
    flexDirection: "row",
    alignItems: "center",
  },
  installBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
    backgroundColor: "rgba(129, 236, 255, 0.06)",
    alignItems: "center",
    justifyContent: "center",
  },
  installText: {
    fontSize: font.mini,
    fontWeight: "700",
    color: Color.accent,
    fontFamily: FontFamily.display,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  setupBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.3)",
    backgroundColor: "rgba(16, 185, 129, 0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  setupText: {
    fontSize: font.mini,
    fontWeight: "700",
    color: Color.success,
    fontFamily: FontFamily.display,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  ok: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  okIcon: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.success,
  },
  okLabel: {
    fontSize: font.mini,
    color: Color.success,
    fontFamily: FontFamily.mono,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
});
