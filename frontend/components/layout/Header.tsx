import { useState, useEffect } from "react";
import { View, Text, StyleSheet, Pressable, Image, useWindowDimensions } from "react-native";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import { getItem, saveItem } from "@/utils/storage";
import { t, setLocale as setI18nLocale } from "@/i18n";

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

  const handleMenuSelect = (modalType: string) => {
    setDropdownOpen(false);
    openModal(modalType as any);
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
        <View style={styles.brandSep} />
        <Text style={styles.brandSub}>
          {t("header.operationsConsole")}
        </Text>
        <Text style={styles.version}>v0.1</Text>
      </View>

      {/* Right actions */}
      <View style={styles.actions}>
        <View style={styles.actionsRow}>
          {/* Language toggle */}
          <Pressable style={styles.langBtn} onPress={toggleLanguage}>
            <Text style={[styles.langIcon, { fontSize: 12, color: "#A5ABB8" }]}>🌐</Text>
            <Text style={styles.langText}>{lang.toUpperCase()}</Text>
          </Pressable>

          {/* Dropdown trigger */}
          <View style={styles.dropdownWrapper}>
            <Pressable
              style={[styles.menuBtn, dropdownOpen && styles.menuBtnActive]}
              onPress={() => setDropdownOpen((v) => !v)}
            >
              <Text style={styles.menuLines}>☰</Text>
              <Text style={styles.menuBtnText}>{t("header.consoleMenu")} ▾</Text>
            </Pressable>

            {dropdownOpen && (
              <>
                {/* Backdrop to close */}
                <Pressable style={styles.dropdownBackdrop} onPress={() => setDropdownOpen(false)} />
                <View style={styles.dropdown}>
                  <DropdownItem icon="＋" label={t("header.controlPlane")} onPress={() => handleMenuSelect("control-plane")} />
                  <DropdownItem icon="⚙" label={t("header.configure")} onPress={() => handleMenuSelect("settings")} />
                  <DropdownItem icon="✏" label={t("header.promptEditor")} onPress={() => handleMenuSelect("prompt-editor")} />
                  <DropdownItem icon="⊞" label={t("header.gitProjects")} onPress={() => handleMenuSelect("git-projects")} />
                  <DropdownItem icon="⚡" label="⚡ Hooks" onPress={() => handleMenuSelect("hooks")} />
                  <View style={styles.dropdownDivider} />
                  <DropdownItem icon="↺" label={t("header.reset")} onPress={handleResetDashboard} />
                  <View style={styles.dropdownDivider} />
                  <DropdownItem
                    icon="◁"
                    label={t("header.leftPanel")}
                    onPress={() => { setDropdownOpen(false); toggleSidebar(); }}
                    active={sidebarOpen}
                  />
                  <DropdownItem
                    icon="▷"
                    label={t("header.rightPanel")}
                    onPress={() => { setDropdownOpen(false); toggleRightSidebar(); }}
                    active={rightSidebarOpen}
                  />
                </View>
              </>
            )}
          </View>

          {/* Separator */}
          <View style={styles.verticalSep} />

          {/* Connection status */}
          <View style={styles.connStatus}>
            <View style={styles.statusDot} />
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
}: {
  icon: string;
  label: string;
  onPress: () => void;
  danger?: boolean;
  active?: boolean;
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
      <Text style={[styles.dropdownIcon, danger && styles.dropdownIconDanger, active && styles.dropdownIconActive]}>
        {icon}
      </Text>
      <Text style={[styles.dropdownText, danger && styles.dropdownTextDanger, active && styles.dropdownTextActive]}>
        {label}
      </Text>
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
    WebkitBackdropFilter: "blur(12px)",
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
    shadowColor: "rgba(129, 236, 255, 0.25)",
    shadowOffset: { width: 0, height: 0 },
    shadowRadius: 10,
    marginRight: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  brandIcon: {
    width: 32,
    height: 32,
  },
  brandName: {
    fontSize: 17,
    fontWeight: "700",
    color: "#81ECFF",
    fontFamily: "Space Grotesk",
    letterSpacing: -0.34,
  },
  brandSep: {
    width: 1,
    height: 16,
    backgroundColor: "#1D2634",
    marginHorizontal: 10,
  },
  brandSub: {
    fontSize: 10,
    color: "#6F7682",
    fontWeight: "600",
    letterSpacing: 1.5,
    textTransform: "uppercase",
    fontFamily: "Space Grotesk",
  },
  version: {
    opacity: 0.5,
    fontSize: 9,
    fontFamily: "Space Grotesk",
    color: "#6F7682",
    fontWeight: "600",
    marginLeft: 4,
    letterSpacing: 1.5,
    textTransform: "uppercase",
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
  langIcon: {
    fontSize: 12,
  },
  langText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#A5ABB8",
    fontFamily: "Space Grotesk",
    letterSpacing: 0.8,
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
  },
  menuBtnActive: {
    backgroundColor: "rgba(129, 236, 255, 0.12)",
    borderColor: "rgba(129, 236, 255, 0.4)",
  },
  menuLines: {
    fontSize: 10,
    color: "#81ECFF",
  },
  menuBtnText: {
    color: "#A5ABB8",
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "Space Grotesk",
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
    backgroundColor: "#080F18",
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.18)",
    paddingVertical: 6,
    zIndex: 999,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.6,
    shadowRadius: 20,
    elevation: 20,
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
    fontSize: 11,
    color: "#81ECFF",
    width: 16,
    textAlign: "center",
    lineHeight: 16,
  },
  dropdownIconDanger: {
    color: "#FF716C",
  },
  dropdownIconActive: {
    color: "#81ECFF",
  },
  dropdownText: {
    fontSize: 10,
    color: "#81ECFF",
    fontFamily: "Space Grotesk",
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  dropdownTextDanger: {
    color: "#FF716C",
  },
  dropdownTextActive: {
    color: "#81ECFF",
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
    backgroundColor: "#1D2634",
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
    backgroundColor: "#10B981",
  },
  statusText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#10B981",
    fontFamily: "JetBrains Mono",
  },
  aiLabel: {
    fontSize: 10,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
    marginLeft: 4,
  },
  aiOn: {
    color: "#81ECFF",
    fontWeight: "700",
    fontFamily: "JetBrains Mono",
  },
});
