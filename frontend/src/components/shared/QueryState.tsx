import { type ReactNode, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Path } from "react-native-svg";
import { Color, FontFamily, Spacing } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";

interface QueryStateProps {
  isLoading?: boolean;
  error?: Error | string | null;
  isEmpty?: boolean;
  emptyMessage?: string;
  onRetry?: () => void;
  children: ReactNode;
}

/* ── Pulsing status dot ────────────────────────────────────── */
function StatusDot({ color = "#FF716C" }: { color?: string }) {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const native = Platform.OS !== "web";
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.2, duration: 900, useNativeDriver: native }),
        Animated.timing(opacity, { toValue: 1, duration: 900, useNativeDriver: native }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={{
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: color,
        opacity,
      }}
    />
  );
}

/* ── Thin accent bar / scan‑line ───────────────────────────── */
function ScanLine({ color = "#FF716C" }: { color?: string }) {
  return (
    <View style={scanStyles.row}>
      <View style={[scanStyles.thick, { backgroundColor: color }]} />
      <View style={[scanStyles.thin, { backgroundColor: color }]} />
    </View>
  );
}

const scanStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 3, width: "100%" },
  thick: { width: 24, height: 2 },
  thin: { flex: 1, height: 0.5, opacity: 0.35 },
});

/* ── Radar / warning icon ──────────────────────────────────── */
function WarningRadar({ size = 24, color = "#FF716C" }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.5">
      <Circle cx="12" cy="12" r="10" strokeDasharray="3 3" opacity={0.4} />
      <Circle cx="12" cy="12" r="5" strokeDasharray="2 2" opacity={0.6} />
      <Path d="M12 8v4M12 14h.01" strokeLinecap="round" strokeWidth="2" />
    </Svg>
  );
}

/* ── Empty‑state icon ──────────────────────────────────────── */
function EmptyHex({ size = 24, color = "#81ECFF" }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.5">
      <Path d="M12 2l8 4.5v9L12 20l-8-4.5v-9L12 2z" strokeLinejoin="round" opacity={0.5} />
      <Line x1="4" y1="6.5" x2="20" y2="6.5" strokeDasharray="2 2" opacity={0.25} />
      <Path d="M12 8v4M10 14h4" strokeLinecap="round" opacity={0.6} />
    </Svg>
  );
}

/* ── Main component ────────────────────────────────────────── */
export default function QueryState({
  isLoading,
  error,
  isEmpty,
  emptyMessage = t("queryState.noItemsFound"),
  onRetry,
  children,
}: QueryStateProps) {
  const [retrying, setRetrying] = useState(false);

  const handleRetry = async () => {
    if (!onRetry || retrying) return;
    setRetrying(true);
    try {
      await Promise.all([onRetry(), new Promise((r) => setTimeout(r, 800))]);
    } catch {
      /* swallow */
    } finally {
      setRetrying(false);
    }
  };

  /* ── Loading ──────────────────────────────────────────────── */
  if (isLoading) {
    return (
      <View style={s.center} testID="query-state-loading">
        <ActivityIndicator size="large" color={Color.accent} />
        <Text style={s.loadingText}>{t("queryState.loading")}</Text>
      </View>
    );
  }

  /* ── Error ────────────────────────────────────────────────── */
  if (error) {
    const msg = typeof error === "string" ? error : error.message || t("queryState.unknownError");
    return (
      <View style={s.outer} testID="query-state-error">
        {/* Top accent scan‑line */}
        <ScanLine color="#FF716C" />

        <View style={s.hud}>
          {/* ── Left gutter: icon + vertical accent ── */}
          <View style={s.gutter}>
            <WarningRadar size={22} />
            <View style={s.vertLine} />
          </View>

          {/* ── Right body ── */}
          <View style={s.body}>
            {/* Header row */}
            <View style={s.headerRow}>
              <StatusDot />
              <Text style={s.headerLabel}>{t("queryState.systemLinkOffline")}</Text>
            </View>

            <Text style={s.desc}>
              {t("queryState.desc")}
            </Text>

            {/* Diagnostic grid */}
            <View style={s.diagGrid}>
              <DiagRow label={t("queryState.diagErr")} value={msg} accent />
              <DiagRow label={t("queryState.diagAddr")} value="127.0.0.1:8080" />
              <DiagRow label={t("queryState.diagStatus")} value={t("queryState.connTimeout")} accent />
            </View>

            {/* Action */}
            {onRetry ? (
              <Pressable
                style={[s.actionBtn, retrying && { opacity: 0.45 }]}
                onPress={handleRetry}
                disabled={retrying}
                testID="query-state-retry-button"
              >
                {retrying ? (
                  <View style={s.actionInner}>
                    <ActivityIndicator size="small" color="#FF716C" />
                    <Text style={s.actionText}>{t("queryState.connecting")}</Text>
                  </View>
                ) : (
                  <Text style={s.actionText}>{t("queryState.reEstablishLink")}</Text>
                )}
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Bottom accent */}
        <ScanLine color="#FF716C" />
      </View>
    );
  }

  /* ── Empty ────────────────────────────────────────────────── */
  if (isEmpty) {
    return (
      <View style={s.outer} testID="query-state-empty">
        <ScanLine color="#81ECFF" />
        <View style={s.hud}>
          <View style={s.gutter}>
            <EmptyHex size={22} />
            <View style={[s.vertLine, { backgroundColor: "rgba(129, 236, 255, 0.15)" }]} />
          </View>
          <View style={s.body}>
            <View style={s.headerRow}>
              <StatusDot color="#81ECFF" />
              <Text style={[s.headerLabel, { color: "#81ECFF" }]}>{t("queryState.dataSetEmpty")}</Text>
            </View>
            <Text style={s.desc}>{emptyMessage}</Text>
          </View>
        </View>
        <ScanLine color="#81ECFF" />
      </View>
    );
  }

  return <>{children}</>;
}

/* ── Diagnostic row sub‑component ──────────────────────────── */
function DiagRow({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={s.diagRow}>
      <Text style={s.diagKey}>{label}</Text>
      <View style={s.diagDots} />
      <Text style={[s.diagVal, accent && { color: "rgba(255, 113, 108, 0.9)" }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

/* ── Styles ─────────────────────────────────────────────────── */
const s = StyleSheet.create({
  center: {
    padding: Spacing.five,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
  },
  loadingText: {
    fontSize: font.mini,
    color: Color.textMuted,
    fontFamily: FontFamily.mono,
    letterSpacing: 0.5,
  },

  /* outer wrapper */
  outer: {
    width: "100%",
    padding: Spacing.four,
    gap: Spacing.three,
  },

  /* HUD panel – asymmetric two‑column */
  hud: {
    flexDirection: "row",
    gap: 14,
  },

  /* left gutter */
  gutter: {
    alignItems: "center",
    gap: 8,
    paddingTop: 2,
  },
  vertLine: {
    width: 1,
    flex: 1,
    backgroundColor: "rgba(255, 113, 108, 0.15)",
  },

  /* right body */
  body: {
    flex: 1,
    gap: 10,
  },

  /* header */
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerLabel: {
    fontSize: font.xs,
    fontWeight: "700",
    color: "#FF716C",
    letterSpacing: 1.8,
    fontFamily: FontFamily.mono,
    textTransform: "uppercase",
  },

  desc: {
    fontSize: font.xs,
    color: Color.textSecondary,
    fontFamily: FontFamily.sans,
    lineHeight: font.xs * 1.45,
  },

  /* diagnostic grid */
  diagGrid: {
    backgroundColor: "rgba(0, 0, 0, 0.2)",
    borderLeftWidth: 2,
    borderLeftColor: "rgba(255, 113, 108, 0.25)",
    paddingVertical: 8,
    paddingHorizontal: 10,
    gap: 6,
  },
  diagRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  diagKey: {
    fontSize: 8.5,
    fontFamily: FontFamily.mono,
    color: "rgba(255, 255, 255, 0.3)",
    fontWeight: "600",
    width: 48,
  },
  diagDots: {
    flex: 1,
    height: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255, 255, 255, 0.06)",
  },
  diagVal: {
    fontSize: 8.5,
    fontFamily: FontFamily.mono,
    color: "rgba(255, 255, 255, 0.45)",
    maxWidth: "60%",
  },

  /* action button */
  actionBtn: {
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 113, 108, 0.5)",
    backgroundColor: "rgba(255, 113, 108, 0.08)",
    ...(Platform.OS === "web" ? { cursor: "pointer" } : {}),
  },
  actionInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  actionText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: "#FF716C",
    letterSpacing: 1,
    fontFamily: FontFamily.mono,
  },
});
