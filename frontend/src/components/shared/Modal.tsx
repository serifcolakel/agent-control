import type { ReactNode } from "react";
import {
  Platform,
  Pressable,
  Modal as RNModal,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Color, FontFamily, Spacing } from "@/constants/theme";
import { font } from "@/constants/typography";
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
  scrollable?: boolean;
  testID?: string;
}

export default function Modal({
  visible,
  title,
  onClose,
  children,
  showHeader = true,
  size = "medium",
  tooltipText,
  overlay,
  scrollable = true,
  testID,
}: ModalProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isDesktop = width >= 992;
  const safeBottom = insets?.bottom ?? 0;

  const sheetWidth =
    size === "xlarge"
      ? Math.min(width - 32, 1240)
      : size === "large"
        ? Math.min(width - 32, 1100)
        : Math.min(width - 32, 900);
  const sheetMaxHeight =
    size === "xlarge"
      ? Math.min(height - 64, 1200)
      : size === "large"
        ? Math.min(height - 64, 1000)
        : Math.min(height - 64, 800);

  return (
    <RNModal
      visible={visible}
      transparent
      animationType={isDesktop ? "fade" : "slide"}
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={[styles.overlay, isDesktop && styles.overlayDesktop]} testID={testID}>
        <View
          style={[
            styles.sheet,
            isDesktop && styles.sheetDesktop,
            isDesktop && { width: sheetWidth },
            { maxHeight: sheetMaxHeight },
            !isDesktop && {
              paddingBottom: Math.max(safeBottom, 16),
              flexShrink: 1,
            },
            !isDesktop && !scrollable && { flex: 1 },
          ]}
          testID={testID ? `${testID}-sheet` : undefined}
        >
          {showHeader && <View style={styles.neonTop} />}

          {showHeader && (
            <View style={styles.header}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  flex: 1,
                  flexWrap: "wrap",
                }}
              >
                <Text style={styles.title}>{title}</Text>
                {tooltipText && <InfoTip text={tooltipText} />}
              </View>
              <Pressable
                onPress={onClose}
                style={styles.closeBtn}
                hitSlop={8}
                testID={testID ? `${testID}-close-button` : undefined}
              >
                <Text style={styles.closeIcon}>✕</Text>
              </Pressable>
            </View>
          )}
          {!scrollable ? (
            <View style={[styles.bodyScroll, { flex: 1 }]}>{children}</View>
          ) : (size === "xlarge" || size === "large") && isDesktop ? (
            <View style={[styles.bodyScroll, { flex: 1 }]}>{children}</View>
          ) : (
            <ScrollView
              style={[styles.bodyScroll, !isDesktop && { flexGrow: 0, flexShrink: 1 }]}
              contentContainerStyle={[
                styles.bodyContent,
                !isDesktop && {
                  paddingBottom: Math.max(safeBottom, Spacing.five),
                },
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
    padding: Spacing.five,
    ...Platform.select({
      web: {
        backdropFilter: "blur(12px)",
      },
    }),
  },
  sheet: {
    width: "100%",
    backgroundColor: Color.bg,
    borderTopLeftRadius: Spacing.three,
    borderTopRightRadius: Spacing.three,
    maxHeight: "85%",
    overflow: "hidden",
    ...Platform.select({
      ios: {
        flexShrink: 1,
      },
      android: {
        flexShrink: 1,
      },
    }),
  },
  sheetDesktop: {
    borderRadius: Spacing.two + 4,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.22)",
    ...Platform.select({
      web: {
        boxShadow: "0px 0px 20px rgba(129, 236, 255, 0.1)",
      },
    }),
  },
  neonTop: {
    height: 2,
    backgroundColor: Color.accent,
    opacity: 0.8,
    ...Platform.select({
      web: {
        boxShadow: "0px 0px 10px rgba(129, 236, 255, 0.5)",
      },
    }),
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderBottomWidth: 1,
    borderBottomColor: Color.borderLight,
    backgroundColor: Color.card,
  },
  title: {
    fontSize: font.md,
    fontWeight: "700",
    color: Color.text,
    fontFamily: FontFamily.display,
    textTransform: "uppercase",
    letterSpacing: 1.5,
  },
  closeBtn: {
    width: Spacing.five,
    height: Spacing.five,
    borderRadius: Spacing.two + 4,
    backgroundColor: Color.borderLight,
    justifyContent: "center",
    alignItems: "center",
  },
  closeIcon: {
    fontSize: font.xs,
    color: Color.textMuted,
  },
  bodyScroll: {
    flex: 1,
    backgroundColor: Color.card,
  },
  bodyContent: {
    padding: Spacing.three,
  },
});
