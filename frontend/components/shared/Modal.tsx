import { View, Text, StyleSheet, Pressable, Modal as RNModal, useWindowDimensions, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ReactNode } from "react";
import InfoTip from "./InfoTip";

interface ModalProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  showHeader?: boolean;
  size?: "medium" | "large" | "xlarge";
  tooltipText?: string;
  overlay?: ReactNode;
}

export default function Modal({ visible, title, onClose, children, showHeader = true, size = "medium", tooltipText, overlay }: ModalProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isDesktop = width >= 992;

  const sheetWidth =
    size === "xlarge" ? Math.min(width * 0.92, 1300) :
    size === "large" ? Math.min(width * 0.85, 1000) :
    600;
  const sheetMaxHeight =
    size === "xlarge" ? height * 0.90 :
    size === "large" ? height * 0.85 :
    height * 0.80;

  return (
    <RNModal
      visible={visible}
      transparent
      animationType={isDesktop ? "fade" : "slide"}
      onRequestClose={onClose}
    >
      <View style={[styles.overlay, isDesktop && styles.overlayDesktop]}>
        <View style={[
          styles.sheet,
          isDesktop && styles.sheetDesktop,
          isDesktop && { width: sheetWidth },
          { maxHeight: sheetMaxHeight },
          !isDesktop && { paddingBottom: Math.max(insets.bottom, 16) },
        ]}>
          {/* Top Neon Edge Indicator */}
          {showHeader && <View style={styles.neonTop} />}

          {showHeader && (
            <View style={styles.header}>
              <View style={{ flexDirection: "row", alignItems: "center", flex: 1, flexWrap: "wrap" }}>
                <Text style={styles.title}>{title}</Text>
                {tooltipText && <InfoTip text={tooltipText} />}
              </View>
              <Pressable onPress={onClose} style={styles.closeBtn} hitSlop={8}>
                <Text style={styles.closeIcon}>✕</Text>
              </Pressable>
            </View>
          )}
          {(size === "xlarge" || size === "large") && isDesktop ? (
            <View style={[styles.bodyScroll, { flex: 1 }]}>
              {children}
            </View>
          ) : (
            <ScrollView
              style={styles.bodyScroll}
              contentContainerStyle={[
                styles.bodyContent,
                !isDesktop && { paddingBottom: Math.max(insets.bottom, 20) },
              ]}
              showsVerticalScrollIndicator={true}
              keyboardShouldPersistTaps="handled"
            >
              {children}
            </ScrollView>
          )}
        </View>
        {overlay ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
            {overlay}
          </View>
        ) : null}
      </View>
    </RNModal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(2, 5, 8, 0.85)",
    justifyContent: "flex-end",
  },
  overlayDesktop: {
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    // @ts-ignore - web-only backdrop-filter
    backdropFilter: "blur(12px)",
    WebkitBackdropFilter: "blur(12px)",
  },
  sheet: {
    width: "100%",
    backgroundColor: "#080F18",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: "85%",
    overflow: "hidden",
  },
  sheetDesktop: {
    maxWidth: "95%",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.22)",
    maxHeight: "90%",
    boxShadow: "0px 0px 20px rgba(129, 236, 255, 0.1)",
  },
  neonTop: {
    height: 2,
    backgroundColor: "#81ECFF",
    opacity: 0.8,
    boxShadow: "0px 0px 10px rgba(129, 236, 255, 0.5)",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
    backgroundColor: "#0C141E",
  },
  title: {
    fontSize: 14,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "Space Grotesk",
    textTransform: "uppercase",
    letterSpacing: 1.5,
  },
  closeBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    justifyContent: "center",
    alignItems: "center",
  },
  closeIcon: {
    fontSize: 11,
    color: "#8899AA",
  },
  bodyScroll: {
    flex: 1,
    backgroundColor: "#0C141E",
  },
  bodyContent: {
    padding: 16,
  },
});
