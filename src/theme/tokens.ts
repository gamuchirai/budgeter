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
