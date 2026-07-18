import { Activity, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { Lucide } from "@/components/icons/Icons";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";

interface InfoBannerProps {
  title: string;
  desc: string;
  linkText?: string;
  linkUrl?: string;
}

export default function InfoBanner({ title, desc, linkText, linkUrl }: InfoBannerProps) {
  const [collapsed, setCollapsed] = useState(false);

  const handleOpenUrl = () => {
    if (linkUrl) {
      Linking.openURL(linkUrl).catch(() => {});
    }
  };

  return (
    <View style={styles.banner}>
      <Pressable onPress={() => setCollapsed(!collapsed)} style={styles.header}>
        <View style={styles.headerLeft}>
          <Lucide name="info" size={14} color={Color.accent} />
          <Text style={styles.title}>{title}</Text>
        </View>
        <View style={styles.headerRight}>
          {linkUrl && linkText && !collapsed ? (
            <Pressable onPress={handleOpenUrl} style={styles.linkButton}>
              <Text style={styles.linkText}>{linkText}</Text>
              <Lucide name="external-link" size={11} color={Color.accent} />
            </Pressable>
          ) : null}
          <Lucide name={collapsed ? "chevron-down" : "chevron-up"} size={14} color={Color.textMuted} />
        </View>
      </Pressable>

      <Activity mode={collapsed ? "visible" : "hidden"}>
        <View style={styles.content}>
          <Text style={styles.desc}>{desc}</Text>
        </View>
      </Activity>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: "rgba(129, 236, 255, 0.04)",
    borderColor: "rgba(129, 236, 255, 0.12)",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  title: {
    color: Color.accent,
    fontSize: font.xs,
    fontWeight: "bold",
    fontFamily: FontFamily.mono,
    letterSpacing: 0.5,
    userSelect: 'none'
  },
  content: {
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(129, 236, 255, 0.08)",
    paddingTop: 10,
  },
  desc: {
    color: Color.textSecondary,
    fontSize: font.xs,
    lineHeight: 18,
  },
  linkButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    backgroundColor: "rgba(129, 236, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
  },
  linkText: {
    color: Color.accent,
    fontSize: font.xs,
    fontWeight: "600",
    fontFamily: FontFamily.mono,
  },
});
