import { Platform } from 'react-native';

export const Color = {
  bg: "#080F18",
  card: "#0C141E",
  cardAlt: "#0A1622",
  elevated: "#1D2634",
  input: "#08121D",
  accent: "#81ECFF",
  accentDim: "rgba(129,236,255,0.15)",
  accentDimLight: "rgba(129,236,255,0.08)",
  text: "#E8EEFC",
  textSecondary: "#8899AA",
  textMuted: "#6F7682",
  textTertiary: "#A5ABB8",
  success: "#10B981",
  warning: "#FFD709",
  warningAlt: "#ECC94B",
  error: "#FF716C",
  border: "rgba(129,236,255,0.12)",
  borderLight: "rgba(255,255,255,0.06)",
} as const;

export const Colors = {
  light: {
    text: Color.text,
    background: Color.bg,
    backgroundElement: Color.card,
    backgroundSelected: Color.cardAlt,
    textSecondary: Color.textSecondary,
  },
  dark: {
    text: Color.text,
    background: Color.bg,
    backgroundElement: Color.card,
    backgroundSelected: Color.cardAlt,
    textSecondary: Color.textSecondary,
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const FontFamily = {
  sans: "Inter",
  mono: "JetBrains Mono",
  display: "Space Grotesk",
} as const;

export const Fonts = Platform.select({
  ios: {
    sans: FontFamily.sans,
    serif: "ui-serif",
    rounded: "ui-rounded",
    mono: FontFamily.mono,
  },
  default: {
    sans: FontFamily.sans,
    serif: "serif",
    rounded: "normal",
    mono: FontFamily.mono,
  },
  web: {
    sans: FontFamily.sans,
    serif: "serif",
    rounded: "normal",
    mono: FontFamily.mono,
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
