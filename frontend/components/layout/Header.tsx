import { useState, useEffect } from "react";
import { View, Text, StyleSheet, Pressable, Image } from "react-native";
import { useAgentStore } from "@/stores/agentStore";
import { useUiStore } from "@/stores/uiStore";
import { getItem } from "@/utils/storage";

export default function Header() {
  const agents = useAgentStore((s) => s.agents);
  const loading = useAgentStore((s) => s.loading);
  const openModal = useUiStore((s) => s.openModal);

  const [menuOpen, setMenuOpen] = useState(false);
  const [logoUrl, setLogoUrl] = useState("http://127.0.0.1:8080/assets/logo.ico");
  const onlineCount = agents.length;

  useEffect(() => {
    async function loadServerLogo() {
      const storedUrl = await getItem("server_url");
      if (storedUrl) {
        // Strip trailing slash if any
        const base = storedUrl.endsWith("/") ? storedUrl.slice(0, -1) : storedUrl;
        setLogoUrl(`${base}/assets/logo.ico`);
      }
    }
    loadServerLogo();
  }, []);

  const handleMenuSelect = (modalType: any) => {
    setMenuOpen(false);
    openModal(modalType);
  };

  return (
    <View style={styles.header}>
      {/* Brand area */}
      <View style={styles.left}>
        <Image source={{ uri: logoUrl }} style={styles.brandIcon} />
        <Text style={styles.brandName}>AGENT CONTROL</Text>
        <View style={styles.brandSep} />
        <Text style={styles.brandSub}>
          Operations Console <Text style={styles.version}>v0.1</Text>
        </Text>
      </View>

      {/* Action / dropdown menu */}
      <View style={styles.actions}>
        <View style={styles.actionsRow}>
          <Pressable
            style={({ pressed }) => [
              styles.menuBtn,
              menuOpen && styles.menuBtnActive,
              pressed && { opacity: 0.8 },
            ]}
            onPress={() => setMenuOpen((v) => !v)}
          >
            <Text style={styles.menuBtnText}>CONSOLE MENU ▾</Text>
          </Pressable>

          <View style={styles.verticalSep} />

          <View style={styles.connStatus}>
            <View style={styles.statusDot} />
            <Text style={styles.statusText}>CONNECTED</Text>
            <Text style={styles.aiLabel}>
              AI: <Text style={styles.aiOn}>ON</Text>
            </Text>
          </View>
        </View>

        {menuOpen && (
          <View style={styles.dropdown}>
            <Pressable style={styles.dropdownItem} onPress={() => handleMenuSelect("create-agent")}>
              <Text style={styles.dropdownText}>✚ Create Agent</Text>
            </Pressable>
            <Pressable style={styles.dropdownItem} onPress={() => handleMenuSelect("settings")}>
              <Text style={styles.dropdownText}>⚙ Settings</Text>
            </Pressable>
            <Pressable style={styles.dropdownItem} onPress={() => handleMenuSelect("secrets")}>
              <Text style={styles.dropdownText}>🔑 Secrets</Text>
            </Pressable>
            <Pressable style={styles.dropdownItem} onPress={() => handleMenuSelect("cli-tools")}>
              <Text style={styles.dropdownText}>🛠 CLI Tools status</Text>
            </Pressable>
            <Pressable style={styles.dropdownItem} onPress={() => handleMenuSelect("git-projects")}>
              <Text style={styles.dropdownText}>📂 Git Projects sync</Text>
            </Pressable>
            <Pressable style={styles.dropdownItem} onPress={() => handleMenuSelect("runtime-inspector")}>
              <Text style={styles.dropdownText}>🔎 Runtime Inspector</Text>
            </Pressable>
            <Pressable style={styles.dropdownItem} onPress={() => handleMenuSelect("prompts")}>
              <Text style={styles.dropdownText}>📄 Prompts Templates</Text>
            </Pressable>
            <Pressable style={styles.dropdownItem} onPress={() => handleMenuSelect("prompt-editor")}>
              <Text style={styles.dropdownText}>📝 Prompt Editor</Text>
            </Pressable>
            <Pressable style={styles.dropdownItem} onPress={() => handleMenuSelect("hooks")}>
              <Text style={styles.dropdownText}>⚓ Event Hooks</Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: "#080F18",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
    zIndex: 1000,
  },
  left: {
    flexDirection: "row",
    alignItems: "center",
  },
  brandIcon: {
    width: 20,
    height: 20,
    marginRight: 10,
    resizeMode: "contain",
  },
  brandName: {
    fontSize: 13,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "monospace",
    letterSpacing: 1.2,
  },
  brandSep: {
    width: 1,
    height: 14,
    backgroundColor: "rgba(255, 255, 255, 0.15)",
    marginHorizontal: 12,
  },
  brandSub: {
    fontSize: 11,
    color: "#8899AA",
    fontWeight: "500",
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
    gap: 12,
  },
  menuBtn: {
    backgroundColor: "rgba(129, 236, 255, 0.05)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
  },
  menuBtnActive: {
    backgroundColor: "rgba(129, 236, 255, 0.15)",
    borderColor: "#81ECFF",
  },
  menuBtnText: {
    color: "#81ECFF",
    fontSize: 11,
    fontWeight: "700",
    fontFamily: "monospace",
    letterSpacing: 0.5,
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
  dropdown: {
    position: "absolute",
    top: 36,
    right: 0,
    width: 200,
    backgroundColor: "#0C141E",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
    paddingVertical: 4,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 10,
  },
  dropdownItem: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.03)",
  },
  dropdownText: {
    fontSize: 11,
    color: "#E8EEFC",
    fontFamily: "monospace",
    fontWeight: "600",
  },
});
