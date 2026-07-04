export const font = {
  xs: 10,
  mini: 11,
  sm: 12,
  base: 13,
  md: 14,
  lg: 16,
  xl: 18,
  xxl: 24,
  h1: 32,
  display: 48,
} as const;

export const lineHeight = {
  tight: 1.2,
  normal: 1.5,
  relaxed: 1.8,
} as const;

export type FontSize = (typeof font)[keyof typeof font];
