import { useEffect, useState } from "react";
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import {
  ChartBarsIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CodeBracketsIcon,
  EditIcon,
  GearIcon,
  GitProjectsIcon,
  GlobeIcon,
  HamburgerIcon,
  InfoBadge,
  LightningIcon,
  PlusIcon,
  ResetIcon,
} from "@/components/icons/Icons";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { setLocale as setI18nLocale, t } from "@/i18n";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import { ModalType } from "@/types";
import { getItem, saveItem } from "@/utils/storage";

export default function Header() {
  const { width, height } = useWindowDimensions();
  const isDesktop = width >= 992;

  const _agents = useAgentStore((s) => s.agents);
  const openModal = useUiStore((s) => s.openModal);
  const _sidebarOpen = useUiStore((s) => s.sidebarOpen);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const _rightSidebarOpen = useUiStore((s) => s.rightSidebarOpen);
  const toggleRightSidebar = useUiStore((s) => s.toggleRightSidebar);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [lang, setLang] = useState("en");

  useEffect(() => {
    async function initSettings() {
      const storedLang = await getItem("ac_lang");
      if (storedLang) {
        setLang(storedLang);
        setI18nLocale(storedLang);
      }
    }
    initSettings();
  }, []);

  const inlineButton = (
    icon: React.ReactNode,
    label: string,
    onPress: () => void,
    variant: "ghost" | "secondary" = "ghost",
    tip = false,
    testID?: string,
  ) => {
    const isGhost = variant === "ghost";
    return (
      <Pressable
        style={[styles.inlineBtn, isGhost ? styles.inlineBtnGhost : styles.inlineBtnSecondary]}
        onPress={onPress}
        testID={testID}
      >
        <View style={styles.inlineBtnIcon}>{icon}</View>
        <Text style={[styles.inlineBtnText, { color: isGhost ? Color.accent : Color.textTertiary }]}>{label}</Text>
        {tip && (
          <View style={styles.inlineTip}>
            <InfoBadge size={10} />
          </View>
        )}
      </Pressable>
    );
  };

  const handleMenuSelect = (modalType: ModalType) => {
    setDropdownOpen(false);
    openModal(modalType);
  };

  const handleResetDashboard = () => {
    setDropdownOpen(false);
    if (typeof window !== "undefined") window.location.reload();
  };

  const toggleLanguage = async () => {
    const nextLang = lang === "en" ? "tr" : "en";
    setLang(nextLang);
    await setI18nLocale(nextLang);
    await saveItem("ac_lang", nextLang);
    if (typeof window !== "undefined") window.location.reload();
  };

  return (
    <View className="app-header" style={styles.header}>
      {/* Brand */}
      <View style={styles.left}>
        <View style={[styles.brandIconWrap, !isDesktop && { width: 24, height: 24, marginRight: 6 }]}>
          <Image
            source={require("@/assets/images/icon.png")}
            style={[styles.brandIcon, !isDesktop && { width: 18, height: 18 }]}
            resizeMode="contain"
          />
        </View>
        <Text style={[styles.brandName, !isDesktop && { fontSize: 13, letterSpacing: -0.1 }]}>AGENT CONTROL</Text>
        {isDesktop && (
          <>
            <View style={styles.brandSep} />
            <Text style={styles.brandSub}>{t("header.operationsConsole")} v0.1</Text>
          </>
        )}
      </View>

      {/* Right actions */}
      <View style={styles.actions}>
        <View style={[styles.actionsRow, !isDesktop && { gap: 4 }]}>
          {/* Language toggle */}
          {isDesktop && (
            <Pressable style={styles.langBtn} onPress={toggleLanguage} testID="header-language-toggle-button">
              <GlobeIcon size={10} color={Color.textTertiary} />
              <Text style={styles.langText}>{lang.toUpperCase()}</Text>
            </Pressable>
          )}

          {/* Desktop: inline action buttons (matching reference .actions-dropdown .dropdown-content on wide screens) */}
          {isDesktop && (
            <View style={styles.inlineActions}>
              {inlineButton(
                <PlusIcon size={10} color={Color.accent} />,
                t("header.controlPlane"),
                () => handleMenuSelect(ModalType.ControlPlane),
                "ghost",
                true,
                "header-control-plane-button",
              )}
              {inlineButton(
                <GearIcon size={10} color={Color.accent} />,
                t("header.configure"),
                () => handleMenuSelect(ModalType.Settings),
                "ghost",
                true,
                "header-configure-button",
              )}
              {inlineButton(
                <CodeBracketsIcon size={10} color={Color.accent} />,
                t("header.cliTools"),
                () => handleMenuSelect(ModalType.CliTools),
                "ghost",
                true,
                "header-cli-tools-button",
              )}
              {inlineButton(
                <CodeBracketsIcon size={10} color={Color.accent} />,
                t("header.globalAgents"),
                () => handleMenuSelect(ModalType.GlobalAgents),
                "ghost",
                true,
                "header-global-agents-button",
              )}
              {inlineButton(
                <EditIcon size={10} color={Color.accent} />,
                t("header.promptEditor"),
                () => handleMenuSelect(ModalType.PromptEditor),
                "ghost",
                true,
                "header-prompt-editor-button",
              )}
              {inlineButton(
                <GitProjectsIcon size={10} color={Color.accent} />,
                t("header.gitProjects"),
                () => handleMenuSelect(ModalType.GitProjects),
                "ghost",
                true,
                "header-git-projects-button",
              )}
              {inlineButton(
                <ChartBarsIcon size={10} color={Color.accent} />,
                "Analytics",
                () => handleMenuSelect(ModalType.Analytics),
                "secondary",
                false,
                "header-analytics-button",
              )}
              {inlineButton(
                <CodeBracketsIcon size={10} color={Color.accent} />,
                "Pipelines",
                () => handleMenuSelect(ModalType.Pipelines),
                "secondary",
                false,
                "header-pipelines-button",
              )}
              {inlineButton(
                <LightningIcon size={10} color={Color.textTertiary} />,
                "Hooks",
                () => handleMenuSelect(ModalType.Hooks),
                "secondary",
                false,
                "header-hooks-button",
              )}
              {inlineButton(
                <ResetIcon size={10} color={Color.textTertiary} />,
                t("header.reset"),
                handleResetDashboard,
                "secondary",
                false,
                "header-reset-button",
              )}
              {inlineButton(
                <ChevronLeftIcon size={10} color={Color.textTertiary} />,
                t("header.leftPanel"),
                () => {
                  toggleSidebar();
                },
                "secondary",
                false,
                "header-left-panel-button",
              )}
              {inlineButton(
                <ChevronRightIcon size={10} color={Color.textTertiary} />,
                t("header.rightPanel"),
                () => {
                  toggleRightSidebar();
                },
                "secondary",
                false,
                "header-right-panel-button",
              )}
            </View>
          )}

          {/* Mobile: dropdown trigger */}
          {!isDesktop && (
            <View style={styles.dropdownWrapper}>
              <Pressable
                style={[
                  styles.menuBtn,
                  dropdownOpen && styles.menuBtnActive,
                  Platform.OS !== "web" && { paddingHorizontal: 10, paddingVertical: 10 },
                ]}
                onPress={() => setDropdownOpen((v) => !v)}
                testID="header-console-menu-button"
              >
                <HamburgerIcon size={Platform.OS !== "web" ? 14 : 10} color={Color.textTertiary} />
                {Platform.OS === "web" && <Text style={styles.menuBtnText}>{t("header.consoleMenu")} ▾</Text>}
              </Pressable>
              {dropdownOpen && (
                <>
                  <Pressable
                    style={styles.dropdownBackdrop}
                    onPress={() => setDropdownOpen(false)}
                    testID="header-console-menu-backdrop"
                  />
                  <ScrollView
                    style={[styles.dropdown, !isDesktop && { maxHeight: Math.max(240, height - 120) }]}
                    showsVerticalScrollIndicator={false}
                    nestedScrollEnabled
                  >
                    <DropdownItem
                      icon={<PlusIcon size={10} />}
                      label={t("header.controlPlane")}
                      onPress={() => handleMenuSelect(ModalType.ControlPlane)}
                      tip
                      testID="header-dropdown-control-plane-button"
                    />
                    <DropdownItem
                      icon={<GearIcon size={10} />}
                      label={t("header.configure")}
                      onPress={() => handleMenuSelect(ModalType.Settings)}
                      tip
                      testID="header-dropdown-configure-button"
                    />
                    <DropdownItem
                      icon={<CodeBracketsIcon size={10} />}
                      label={t("header.cliTools")}
                      onPress={() => handleMenuSelect(ModalType.CliTools)}
                      tip
                      testID="header-dropdown-cli-tools-button"
                    />
                    <DropdownItem
                      icon={<CodeBracketsIcon size={10} />}
                      label={t("header.globalAgents")}
                      onPress={() => handleMenuSelect(ModalType.GlobalAgents)}
                      tip
                      testID="header-dropdown-global-agents-button"
                    />
                    <DropdownItem
                      icon={<EditIcon size={10} />}
                      label={t("header.promptEditor")}
                      onPress={() => handleMenuSelect(ModalType.PromptEditor)}
                      tip
                      testID="header-dropdown-prompt-editor-button"
                    />
                    <DropdownItem
                      icon={<GitProjectsIcon size={10} />}
                      label={t("header.gitProjects")}
                      onPress={() => handleMenuSelect(ModalType.GitProjects)}
                      tip
                      testID="header-dropdown-git-projects-button"
                    />
                    <DropdownItem
                      icon={<ChartBarsIcon size={10} />}
                      label="Analytics"
                      onPress={() => handleMenuSelect(ModalType.Analytics)}
                      testID="header-dropdown-analytics-button"
                    />
                    <DropdownItem
                      icon={<CodeBracketsIcon size={10} />}
                      label="Pipelines"
                      onPress={() => handleMenuSelect(ModalType.Pipelines)}
                      testID="header-dropdown-pipelines-button"
                    />
                    <DropdownItem
                      icon={<LightningIcon size={10} />}
                      label="⚡ Hooks"
                      onPress={() => handleMenuSelect(ModalType.Hooks)}
                      testID="header-dropdown-hooks-button"
                    />
                    <DropdownItem
                      icon={<GlobeIcon size={10} color={Color.accent} />}
                      label={lang === "en" ? "TÜRKÇE'YE GEÇ" : "SWITCH TO ENGLISH"}
                      onPress={toggleLanguage}
                      testID="header-dropdown-language-button"
                    />
                    <View style={styles.dropdownDivider} />
                    <DropdownItem
                      icon={<ResetIcon size={10} />}
                      label={t("header.reset")}
                      onPress={handleResetDashboard}
                      testID="header-dropdown-reset-button"
                    />
                    <View style={styles.dropdownDivider} />
                    <DropdownItem
                      icon={<ChevronLeftIcon size={10} />}
                      label={t("header.leftPanel")}
                      onPress={() => {
                        setDropdownOpen(false);
                        openModal(ModalType.LeftPanel);
                      }}
                      testID="header-dropdown-left-panel-button"
                    />
                    <DropdownItem
                      icon={<ChevronRightIcon size={10} />}
                      label={t("header.rightPanel")}
                      onPress={() => {
                        setDropdownOpen(false);
                        openModal(ModalType.RightPanel);
                      }}
                      testID="header-dropdown-right-panel-button"
                    />
                  </ScrollView>
                </>
              )}
            </View>
          )}

          {/* Separator */}
          <View style={styles.verticalSep} />

          {/* Connection status */}
          <View style={[styles.connStatus, !isDesktop && { gap: 4 }]}>
            <View className="pulse" style={styles.statusDot} />
            <Text style={[styles.statusText, !isDesktop && { fontSize: 10 }]}>{t("header.connected")}</Text>
            <Text style={[styles.aiLabel, !isDesktop && { fontSize: 10, marginLeft: 2 }]}>
              {t("header.ai")}: <Text style={[styles.aiOn, !isDesktop && { fontSize: 10 }]}>{t("header.on")}</Text>
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function DropdownItem({
  icon,
  label,
  onPress,
  danger = false,
  active = false,
  tip = false,
  testID,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  danger?: boolean;
  active?: boolean;
  tip?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.dropdownItem,
        pressed && styles.dropdownItemPressed,
        active && styles.dropdownItemActive,
      ]}
      onPress={onPress}
      testID={testID}
    >
      <View style={styles.dropdownIcon}>{icon}</View>
      <Text style={[styles.dropdownText, danger && styles.dropdownTextDanger, active && styles.dropdownTextActive]}>
        {label}
      </Text>
      {tip && (
        <View style={styles.infoTipWrap}>
          <InfoBadge size={12} />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 6,
    minHeight: 56,
    backgroundColor: "rgba(8, 15, 24, 0.92)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(129, 236, 255, 0.1)",
    zIndex: 1000,
    position: "sticky",
    top: 0,
    ...Platform.select({
      web: {
        backdropFilter: "blur(12px)",
      },
    }),
    flexShrink: 0,
  },
  left: {
    flexDirection: "row",
    alignItems: "center",
  },
  brandIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 8,
    padding: 6,
    backgroundColor: "rgba(129, 236, 255, 0.08)",
    borderColor: "rgba(129, 236, 255, 0.2)",
    borderWidth: 1,
    marginRight: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  brandIcon: {
    width: 26,
    height: 26,
  },
  brandName: {
    fontSize: font.xl,
    fontWeight: "700",
    color: Color.accent,
    fontFamily: FontFamily.display,
    letterSpacing: -0.34,
  },
  brandSep: {
    width: 1,
    height: 16,
    backgroundColor: Color.elevated,
    marginHorizontal: 10,
  },
  brandSub: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontWeight: "600",
    letterSpacing: 1.5,
    textTransform: "uppercase",
    fontFamily: FontFamily.display,
  },
  actions: {
    position: "relative",
    zIndex: 1001,
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
    justifyContent: "flex-end",
  },
  langBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    cursor: "pointer",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    backgroundColor: "transparent",
  },
  langText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.textTertiary,
    fontFamily: FontFamily.display,
    letterSpacing: 0.8,
  },
  inlineActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  inlineBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    cursor: "pointer",
  },
  inlineBtnIcon: {
    width: 14,
    height: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  inlineBtnText: {
    fontSize: font.xs,
    fontWeight: "700",
    fontFamily: FontFamily.display,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  inlineTip: {
    opacity: 0.5,
    marginLeft: 2,
  },
  inlineBtnGhost: {
    borderColor: "rgba(129, 236, 255, 0.25)",
    backgroundColor: "transparent",
  },
  inlineBtnSecondary: {
    borderColor: "rgba(255, 255, 255, 0.1)",
    backgroundColor: "transparent",
  },
  dropdownWrapper: {
    position: "relative",
  },
  menuBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    cursor: "pointer",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    backgroundColor: "transparent",
    borderRadius: 0,
  },
  menuBtnActive: {
    backgroundColor: "rgba(129, 236, 255, 0.12)",
    borderColor: "rgba(129, 236, 255, 0.4)",
  },
  menuBtnText: {
    color: Color.textTertiary,
    fontSize: font.xs,
    fontWeight: "700",
    fontFamily: FontFamily.display,
    letterSpacing: 0.8,
  },
  dropdownBackdrop: {
    position: Platform.select({ web: "fixed", default: "absolute" }) as "absolute" | "fixed",
    top: Platform.select({ web: 0, default: -56 }) as number,
    left: Platform.select({ web: 0, default: -200 }) as number,
    right: Platform.select({ web: 0, default: -200 }) as number,
    bottom: Platform.select({ web: 0, default: -1000 }) as number,
    zIndex: 998,
  },
  dropdown: {
    position: "absolute",
    top: 40,
    right: 0,
    minWidth: 200,
    backgroundColor: Color.bg,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.18)",
    paddingVertical: 6,
    zIndex: 999,
    boxShadow: "0px 8px 20px rgba(0, 0, 0, 0.6)",
  },
  dropdownItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "transparent",
  },
  dropdownItemPressed: {
    backgroundColor: "rgba(255, 255, 255, 0.03)",
  },
  dropdownItemActive: {
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  dropdownIcon: {
    width: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
  },

  dropdownText: {
    fontSize: font.xs,
    color: Color.accent,
    fontFamily: FontFamily.display,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  dropdownTextDanger: {
    color: Color.error,
  },
  dropdownTextActive: {
    color: Color.accent,
  },
  infoTipWrap: {
    marginLeft: "auto" as const,
    opacity: 0.5,
  },
  dropdownDivider: {
    height: 1,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    marginVertical: 4,
    width: "100%",
  },
  verticalSep: {
    width: 1,
    height: 16,
    backgroundColor: Color.elevated,
  },
  connStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Color.success,
  },
  statusText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.success,
    fontFamily: FontFamily.mono,
  },
  aiLabel: {
    fontSize: font.xs,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    marginLeft: 4,
  },
  aiOn: {
    color: Color.accent,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
  },
});
