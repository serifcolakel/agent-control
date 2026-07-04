import React, { useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Color, FontFamily, Spacing } from "@/constants/theme";
import { font } from "@/constants/typography";
import { InfoBadge } from "@/components/icons/Icons";

interface InfoTipProps {
  text: string;
}

export default function InfoTip({ text }: InfoTipProps) {
  const [visible, setVisible] = useState(false);

  return (
    <View style={styles.container}>
      <Pressable
        style={styles.badge}
        onPress={() => setVisible(!visible)}
        hitSlop={6}
      >
        <InfoBadge size={12} />
      </Pressable>
      {visible && (
        <View style={styles.tipBox}>
          <Text style={styles.tipText}>{text}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "relative",
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
    zIndex: 9999,
  },
  badge: {
    marginLeft: 6,
    paddingHorizontal: Spacing.one,
    paddingVertical: Spacing.half,
  },
  badgeText: {
    fontSize: font.sm,
    color: Color.accent,
    opacity: 0.8,
    fontFamily: FontFamily.mono,
  },
  tipBox: {
    position: "absolute",
    top: 20,
    left: 0,
    width: 250,
    backgroundColor: Color.bg,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.4)",
    borderRadius: 6,
    padding: 10,
    zIndex: 99999,
    ...({
      boxShadow: "0px 6px 20px rgba(0, 0, 0, 0.6)",
    } as any),
  },
  tipText: {
    fontSize: font.xs,
    color: Color.textTertiary,
    fontFamily: FontFamily.sans,
    lineHeight: font.xs * 1.4,
  },
});
