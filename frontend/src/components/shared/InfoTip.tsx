import React, { useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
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
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: 12,
    color: "#81ECFF",
    opacity: 0.8,
    fontFamily: "JetBrains Mono",
  },
  tipBox: {
    position: "absolute",
    top: 20,
    left: 0,
    width: 250,
    backgroundColor: "#080F18",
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
    fontSize: 10,
    color: "#A5ABB8",
    fontFamily: "Inter",
    lineHeight: 14,
  },
});
