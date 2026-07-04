/**
 * Centralized typography scale for the entire app.
 * Change values here to update font sizes globally.
 * Fx: size 7px → xs → 9 → but we keep 12 min.
 *    Tüm componentler buradan import alır.
 */

export const font = {
  /** İstatistik değerleri, badge'ler */
  mini: 11,
  /** Buton etiketleri, sidebar ikon yazıları */
  sm: 12,
  /** Normal metin, input değerleri */
  base: 13,
  /** Alt başlıklar, kart isimleri */
  md: 14,
  /** Modal başlıkları, section heading */
  lg: 16,
  /** Header başlık */
  xl: 18,
  /** Clock time gibi büyük */
  xxl: 24,
} as const;

export const lineHeight = {
  tight: 1.2,
  normal: 1.5,
  relaxed: 1.8,
} as const;

export type FontSize = (typeof font)[keyof typeof font];
