import rawTokens from './tokens.json';

/** Canonical Hearth design tokens imported from `src/theme/tokens.json`. */
export const tokens = rawTokens;

export const colors = tokens.colors;
export const avatarPalette = tokens.avatarPalette;
export const categoryAccents = tokens.categoryAccents;
export const spacing = tokens.spacing;
export const radii = tokens.radii;
export const shadows = tokens.shadows;
export const motion = tokens.motion;
export const typography = tokens.typography;

export type ColorToken = keyof typeof colors;
export type SpacingToken = keyof typeof spacing;
export type RadiusToken = keyof typeof radii;
export type ShadowToken = keyof typeof shadows;
export type TypographyVariant = keyof typeof typography;

const HEX_6_RE = /^#([0-9a-fA-F]{6})$/;
const HEX_3_RE = /^#([0-9a-fA-F]{3})$/;

/** Converts a `#RRGGBB` or `#RGB` hex color to an `rgba(...)` tint at the given opacity. */
export function tintHex(
  hex: string,
  opacity = 0.18,
  fallback: string = colors.surfaceMuted
): string {
  const trimmed = hex.trim();
  let fullHex: string | null = null;
  const match6 = HEX_6_RE.exec(trimmed);
  if (match6) {
    fullHex = match6[1];
  } else {
    const match3 = HEX_3_RE.exec(trimmed);
    if (match3) {
      const [r, g, b] = match3[1].split('');
      fullHex = `${r}${r}${g}${g}${b}${b}`;
    }
  }
  if (!fullHex) return fallback;
  const r = parseInt(fullHex.slice(0, 2), 16);
  const g = parseInt(fullHex.slice(2, 4), 16);
  const b = parseInt(fullHex.slice(4, 6), 16);
  const clamped = Math.max(0, Math.min(1, opacity));
  return `rgba(${r}, ${g}, ${b}, ${clamped})`;
}
