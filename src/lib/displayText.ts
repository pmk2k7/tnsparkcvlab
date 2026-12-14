import type { DisplaySize } from './stage';

/**
 * Font size for the `show` block readout, in CSS pixels. Sizes are picked from
 * the picture size so the text stays readable without covering the photo.
 */
const RULES: Record<DisplaySize, { scale: number; min: number; max: number }> = {
  small: { scale: 0.045, min: 12, max: 18 },
  medium: { scale: 0.07, min: 16, max: 26 },
  large: { scale: 0.1, min: 22, max: 40 },
};

export function displayFontSize(size: DisplaySize, width: number, height: number): number {
  const rule = RULES[size] ?? RULES.small;
  return Math.max(rule.min, Math.min(rule.max, Math.round(Math.min(width, height) * rule.scale)));
}
