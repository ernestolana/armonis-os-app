/**
 * WCAG 2.1 sRGB relative luminance utilities for adaptive light/dark OS theming.
 */

const HEX_6_RE = /^#([0-9a-fA-F]{6})$/;

export function getHexRelativeLuminance(hex: string | undefined | null): number {
  if (!hex) return 0;
  const match = hex.trim().match(HEX_6_RE);
  if (!match) return 0;

  const num = parseInt(match[1], 16);
  const channels = [(num >> 16) & 255, (num >> 8) & 255, num & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });

  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/**
 * Returns true when a 6-digit hex canvas background requires dark foreground ink
 * for WCAG AA/AAA readability (threshold 0.42 separates all dark themes from
 * daylight, paper, pastel, and white canvases).
 */
export function isLightColor(hex: string | undefined | null): boolean {
  return getHexRelativeLuminance(hex) > 0.42;
}
