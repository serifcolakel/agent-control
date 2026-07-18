import { useCallback, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { InfoBadge } from "@/components/icons/Icons";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";

interface InfoTipProps {
  text: string;
}

export default function InfoTip({ text }: InfoTipProps) {
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState({ x: 10, y: 60 });

  const show = useCallback((e: { nativeEvent?: { pageX: number; pageY: number }; pageX?: number; pageY?: number }) => {
    try {
      const pageX = e?.nativeEvent?.pageX ?? e?.pageX ?? 10;
      const pageY = e?.nativeEvent?.pageY ?? e?.pageY ?? 60;
      setPos({ x: pageX - 10, y: pageY + 20 });
    } catch {
      setPos({ x: 10, y: 60 });
    }
    setVisible(true);
  }, []);

  return (
    <>
      <View style={styles.container} onPointerEnter={show}>
        <InfoBadge size={12} />
      </View>
      {visible && (
        <Modal transparent visible onRequestClose={() => setVisible(false)}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setVisible(false)}>
            <View style={[styles.tipBox, { left: pos.x, top: pos.y }]}>
              <Text style={styles.tipText}>{text}</Text>
            </View>
          </Pressable>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    marginLeft: 6,
    cursor: "pointer",
  },
  tipBox: {
    position: "absolute",
    width: 280,
    backgroundColor: "#1D2634",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.5)",
    borderRadius: 8,
    padding: 12,
    zIndex: 9999999,
  },
  tipText: {
    fontSize: font.xs,
    color: Color.text,
    fontFamily: FontFamily.sans,
    lineHeight: font.xs * 1.5,
  },
});
