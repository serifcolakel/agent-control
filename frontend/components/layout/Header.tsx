import { useState, useEffect } from "react";
import { View, Text, StyleSheet, Pressable, Image, useWindowDimensions } from "react-native";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import { getItem, saveItem } from "@/utils/storage";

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
      if (storedLang) setLang(storedLang);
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
    await saveItem("ac_lang", nextLang);
    if (typeof window !== "undefined") window.location.reload();
  };

  return (
    <View className="app-header" style={styles.header}>
      {/* Brand */}
      <View style={styles.left}>
        <Image source={{ uri: logoUrl }} style={{ width: 16, height: 16, marginRight: 8 } as any} resizeMode="contain" />
        <Text style={styles.brandName}>AGENT CONTROL</Text>
        <View style={styles.brandSep} />
        <Text style={styles.brandSub}>
          Operations Console <Text style={styles.version}>v0.1</Text>
        </Text>
      </View>

      {/* Right actions */}
      <View style={styles.actions}>
        <View style={styles.actionsRow}>
          {/* Language toggle */}
          <Pressable style={styles.langBtn} onPress={toggleLanguage}>
            {/* Globe SVG via unicode approximation */}
            <Text style={styles.langIcon}>🌐</Text>
            <Text style={styles.langText}>{lang.toUpperCase()}</Text>
          </Pressable>

          {/* Dropdown trigger */}
          <View style={styles.dropdownWrapper}>
            <Pressable
              style={[styles.menuBtn, dropdownOpen && styles.menuBtnActive]}
              onPress={() => setDropdownOpen((v) => !v)}
            >
              <Text style={styles.menuLines}>☰</Text>
              <Text style={styles.menuBtnText}>CONSOLE MENU ▾</Text>
            </Pressable>

            {dropdownOpen && (
              <>
                {/* Backdrop to close */}
                <Pressable style={styles.dropdownBackdrop} onPress={() => setDropdownOpen(false)} />
                <View style={styles.dropdown}>
                  <DropdownItem icon="+" label="CONTROL PLANE" onPress={() => handleMenuSelect("create-agent")} />
                  <DropdownItem icon="⚙" label="CONFIGURE" onPress={() => handleMenuSelect("settings")} />
                  <DropdownItem icon="✏" label="PROMPT EDITOR" onPress={() => handleMenuSelect("prompt-editor")} />
                  <DropdownItem icon="📂" label="GIT PROJECTS" onPress={() => handleMenuSelect("git-projects")} />
                  <DropdownItem icon="⚡" label="HOOKS" onPress={() => handleMenuSelect("hooks")} />
                  <View style={styles.dropdownDivider} />
                  <DropdownItem icon="↺" label="RESET" onPress={handleResetDashboard} danger />
                  <View style={styles.dropdownDivider} />
                  <DropdownItem
                    icon="◁"
                    label="LEFT PANEL"
                    onPress={() => { setDropdownOpen(false); toggleSidebar(); }}
                    active={sidebarOpen}
                  />
                  <DropdownItem
                    icon="▷"
                    label="RIGHT PANEL"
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
            <Text style={styles.statusText}>CONNECTED</Text>
            <Text style={styles.aiLabel}>
              AI: <Text style={styles.aiOn}>ON</Text>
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
  brandIcon: {
    width: 16,
    height: 16,
    marginRight: 8,
  },
  brandName: {
    fontSize: 12,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "monospace",
    letterSpacing: 1.2,
  },
  brandSep: {
    width: 1,
    height: 12,
    backgroundColor: "rgba(255, 255, 255, 0.15)",
    marginHorizontal: 10,
  },
  brandSub: {
    fontSize: 10,
    color: "#8899AA",
    fontWeight: "500",
    fontFamily: "monospace",
  },
  version: {
    opacity: 0.5,
    fontSize: 9,
    fontFamily: "monospace",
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
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    backgroundColor: "transparent",
  },
  langIcon: {
    fontSize: 9,
  },
  langText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#8899AA",
    fontFamily: "monospace",
  },
  dropdownWrapper: {
    position: "relative",
  },
  menuBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(129, 236, 255, 0.05)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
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
    color: "#81ECFF",
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "monospace",
    letterSpacing: 0.5,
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
    top: 36,
    right: 0,
    minWidth: 190,
    backgroundColor: "#0C141E",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.18)",
    paddingVertical: 4,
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
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  dropdownItemPressed: {
    backgroundColor: "rgba(255, 255, 255, 0.04)",
  },
  dropdownItemActive: {
    backgroundColor: "rgba(129, 236, 255, 0.05)",
  },
  dropdownIcon: {
    fontSize: 11,
    color: "#8899AA",
    width: 14,
    textAlign: "center",
  },
  dropdownIconDanger: {
    color: "#FF716C",
  },
  dropdownIconActive: {
    color: "#81ECFF",
  },
  dropdownText: {
    fontSize: 11,
    color: "#C8D0DC",
    fontFamily: "monospace",
    fontWeight: "600",
  },
  dropdownTextDanger: {
    color: "#FF716C",
  },
  dropdownTextActive: {
    color: "#81ECFF",
  },
  dropdownDivider: {
    height: 1,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    marginVertical: 3,
  },
  verticalSep: {
    width: 1,
    height: 16,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
  },
  connStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  statusDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: "#10B981",
  },
  statusText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#10B981",
    fontFamily: "monospace",
    letterSpacing: 0.5,
  },
  aiLabel: {
    fontSize: 10,
    color: "#8899AA",
    fontFamily: "monospace",
    marginLeft: 4,
  },
  aiOn: {
    color: "#81ECFF",
    fontWeight: "700",
  },
});
