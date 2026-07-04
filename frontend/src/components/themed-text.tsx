import { StyleSheet, Text, type TextProps } from 'react-native';

import { FontFamily } from '@/constants/theme';
import { font } from '@/constants/typography';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'subtitle' | 'link' | 'code';
};

export function ThemedText({ style, type = 'default', ...rest }: ThemedTextProps) {
  return (
    <Text
      style={[
        styles.base,
        type === 'default' && styles.default,
        type === 'title' && styles.title,
        type === 'small' && styles.small,
        type === 'subtitle' && styles.subtitle,
        type === 'link' && styles.link,
        type === 'code' && styles.code,
        style,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  base: {
    color: "#E8EEFC",
  },
  default: {
    fontSize: font.base,
    lineHeight: font.base * 1.5,
  },
  title: {
    fontSize: font.display,
    fontWeight: "600",
    lineHeight: font.display * 1.1,
  },
  small: {
    fontSize: font.sm,
    lineHeight: font.sm * 1.5,
    fontWeight: "500",
  },
  subtitle: {
    fontSize: font.h1,
    lineHeight: font.h1 * 1.3,
    fontWeight: "600",
  },
  link: {
    fontSize: font.md,
    lineHeight: font.md * 1.8,
    color: "#3c87f7",
  },
  code: {
    fontFamily: FontFamily.mono,
    fontWeight: "500",
    fontSize: font.sm,
  },
});
