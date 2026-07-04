import { useState, useEffect } from "react";
import { View, Text, StyleSheet, Pressable, Image, useWindowDimensions } from "react-native";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import { getItem, saveItem } from "@/utils/storage";
import { t, setLocale as setI18nLocale } from "@/i18n";
import { ModalType } from "@/types";
import { Color, FontFamily, Spacing } from "@/constants/theme";
import { font } from "@/constants/typography";
import {
  GlobeIcon,
  HamburgerIcon,
  PlusIcon,
  GearIcon,
  EditIcon,
  GitProjectsIcon,
  LightningIcon,
  ResetIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  InfoBadge,
} from "@/components/icons/Icons";

export default function Header() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 992;

  const agents = useAgentStore((s) => s.agents);
  const openModal = useUiStore((s) => s.openModal);
  const sidebarOpen = useUiStore((s) => s.sidebarOpen);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const rightSidebarOpen = useUiStore((s) => s.rightSidebarOpen);
  const toggleRightSidebar = useUiStore((s) => s.toggleRightSidebar);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [logoUrl, setLogoUrl] = useState("http://127.0.0.1:8080/assets/logo.ico");
  const [lang, setLang] = useState("en");

  useEffect(() => {
    async function initSettings() {
      const storedUrl = await getItem("server_url");
      if (storedUrl) {
        const base = storedUrl.endsWith("/") ? storedUrl.slice(0, -1) : storedUrl;
        setLogoUrl(`${base}/assets/logo.ico`);
      }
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
    tip = false
  ) => {
    const isGhost = variant === "ghost";
    return (
      <Pressable
        style={[styles.inlineBtn, isGhost ? styles.inlineBtnGhost : styles.inlineBtnSecondary]}
        onPress={onPress}
      >
        <View style={styles.inlineBtnIcon}>{icon}</View>
        <Text style={[styles.inlineBtnText, { color: isGhost ? Color.accent : Color.textTertiary }]}>
          {label}
        </Text>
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
        <View style={styles.brandIconWrap}>
          <Image source={{ uri: logoUrl }} style={styles.brandIcon as any} resizeMode="contain" />
        </View>
        <Text style={styles.brandName}>AGENT CONTROL</Text>
        {isDesktop && (
          <>
            <View style={styles.brandSep} />
            <Text style={styles.brandSub}>
              {t("header.operationsConsole")} v0.1
            </Text>
          </>
        )}
      </View>

      {/* Right actions */}
      <View style={styles.actions}>
        <View style={styles.actionsRow}>
          {/* Language toggle */}
          <Pressable style={styles.langBtn} onPress={toggleLanguage}>
            <GlobeIcon size={10} color={Color.textTertiary} />
            <Text style={styles.langText}>{lang.toUpperCase()}</Text>
          </Pressable>

          {/* Desktop: inline action buttons (matching reference .actions-dropdown .dropdown-content on wide screens) */}
          {isDesktop && (
            <View style={styles.inlineActions}>
              {inlineButton(<PlusIcon size={10} color={Color.accent} />, t("header.controlPlane"), () => handleMenuSelect(ModalType.ControlPlane), "ghost", true)}
              {inlineButton(<GearIcon size={10} color={Color.accent} />, t("header.configure"), () => handleMenuSelect(ModalType.Settings), "ghost", true)}
              {inlineButton(<EditIcon size={10} color={Color.accent} />, t("header.promptEditor"), () => handleMenuSelect(ModalType.PromptEditor), "ghost", true)}
              {inlineButton(<GitProjectsIcon size={10} color={Color.accent} />, t("header.gitProjects"), () => handleMenuSelect(ModalType.GitProjects), "ghost", true)}
              {inlineButton(<LightningIcon size={10} color={Color.textTertiary} />, "Hooks", () => handleMenuSelect(ModalType.Hooks), "secondary")}
              {inlineButton(<ResetIcon size={10} color={Color.textTertiary} />, t("header.reset"), handleResetDashboard, "secondary")}
              {inlineButton(<ChevronLeftIcon size={10} color={Color.textTertiary} />, t("header.leftPanel"), () => { toggleSidebar(); }, "secondary", false)}
              {inlineButton(<ChevronRightIcon size={10} color={Color.textTertiary} />, t("header.rightPanel"), () => { toggleRightSidebar(); }, "secondary", false)}
            </View>
          )}

          {/* Mobile: dropdown trigger */}
          {!isDesktop && (
            <View style={styles.dropdownWrapper}>
              <Pressable
                style={[styles.menuBtn, dropdownOpen && styles.menuBtnActive]}
                onPress={() => setDropdownOpen((v) => !v)}
              >
                <HamburgerIcon size={10} color={Color.textTertiary} />
                <Text style={styles.menuBtnText}>{t("header.consoleMenu")} ▾</Text>
              </Pressable>
              {dropdownOpen && (
                <>
                  <Pressable style={styles.dropdownBackdrop} onPress={() => setDropdownOpen(false)} />
                  <View style={styles.dropdown}>
                    <DropdownItem icon={<PlusIcon size={10} />} label={t("header.controlPlane")} onPress={() => handleMenuSelect(ModalType.ControlPlane)} tip />
                    <DropdownItem icon={<GearIcon size={10} />} label={t("header.configure")} onPress={() => handleMenuSelect(ModalType.Settings)} tip />
                    <DropdownItem icon={<EditIcon size={10} />} label={t("header.promptEditor")} onPress={() => handleMenuSelect(ModalType.PromptEditor)} tip />
                    <DropdownItem icon={<GitProjectsIcon size={10} />} label={t("header.gitProjects")} onPress={() => handleMenuSelect(ModalType.GitProjects)} tip />
                    <DropdownItem icon={<LightningIcon size={10} />} label="⚡ Hooks" onPress={() => handleMenuSelect(ModalType.Hooks)} />
                    <View style={styles.dropdownDivider} />
                    <DropdownItem icon={<ResetIcon size={10} />} label={t("header.reset")} onPress={handleResetDashboard} />
                    <View style={styles.dropdownDivider} />
                    <DropdownItem icon={<ChevronLeftIcon size={10} />} label={t("header.leftPanel")} onPress={() => { setDropdownOpen(false); openModal(ModalType.LeftPanel); }} />
                    <DropdownItem icon={<ChevronRightIcon size={10} />} label={t("header.rightPanel")} onPress={() => { setDropdownOpen(false); openModal(ModalType.RightPanel); }} />
                  </View>
                </>
              )}
            </View>
          )}

          {/* Separator */}
          <View style={styles.verticalSep} />

          {/* Connection status */}
          <View style={styles.connStatus}>
            <View className="pulse" style={styles.statusDot} />
            <Text style={styles.statusText}>{t("header.connected")}</Text>
            <Text style={styles.aiLabel}>
              {t("header.ai")}: <Text style={styles.aiOn}>{t("header.on")}</Text>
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
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  danger?: boolean;
  active?: boolean;
  tip?: boolean;
}) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.dropdownItem,
        pressed && styles.dropdownItemPressed,
        active && styles.dropdownItemActive,
      ]}
      onPress={onPress}
    >
      <View style={styles.dropdownIcon}>
        {icon}
      </View>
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
    paddingHorizontal: 24,
    paddingVertical: 0,
    height: 56,
    backgroundColor: "rgba(8, 15, 24, 0.92)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(129, 236, 255, 0.1)",
    zIndex: 1000,
    // @ts-ignore — web-only sticky positioning
    position: "sticky",
    top: 0,
    backdropFilter: "blur(12px)",
    flexShrink: 0,
  },
  left: {
    flexDirection: "row",
    alignItems: "center",
  },
  brandIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 4,
    padding: 2,
    backgroundColor: "rgba(129, 236, 255, 0.25)",
    boxShadow: "0px 0px 10px rgba(129, 236, 255, 0.25)",
    marginRight: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  brandIcon: {
    width: 32,
    height: 32,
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
  },
  langBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    cursor: "pointer" as any,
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
    cursor: "pointer" as any,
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
    cursor: "pointer" as any,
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
    position: "fixed" as any,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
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
    marginLeft: "auto" as any,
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
