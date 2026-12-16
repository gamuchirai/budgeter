/// <reference types="jest" />
import fs from 'node:fs';
import path from 'node:path';

import appConfigFactory from '../../app.config';
import { cn } from '../../src/theme/cn';
import rawTokens from '../../src/theme/tokens.json';
import {
  colors,
  motion,
  radii,
  shadows,
  spacing,
  tokens,
  typography,
} from '../../src/theme/tokens';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const tailwindConfig = require('../../tailwind.config.js');

const ROOT_DIR = path.resolve(__dirname, '../..');

describe('Hearth design tokens and configuration', () => {
  // covers: AC-2
  it('maintains parity between tokens.json, tokens.ts, and tailwind.config.js', () => {
    expect(tokens).toEqual(rawTokens);
    expect(colors).toEqual(rawTokens.colors);
    expect(spacing).toEqual(rawTokens.spacing);
    expect(radii).toEqual(rawTokens.radii);
    expect(shadows).toEqual(rawTokens.shadows);
    expect(motion).toEqual(rawTokens.motion);
    expect(typography).toEqual(rawTokens.typography);

    expect(tailwindConfig.theme.extend.colors).toEqual(rawTokens.colors);
    expect(tailwindConfig.theme.extend.fontSize).toBeUndefined();

    for (const [key, value] of Object.entries(rawTokens.spacing)) {
      expect(tailwindConfig.theme.extend.spacing[key]).toBe(`${value}px`);
    }
    for (const [key, value] of Object.entries(rawTokens.radii)) {
      expect(tailwindConfig.theme.extend.borderRadius[key]).toBe(`${value}px`);
    }
  });

  // covers: AC-9
  it('includes Slice 5 dark camera viewfinder tokens in tokens.json and tailwind.config.js', () => {
    expect(rawTokens.colors.cameraBackdrop).toBe('#0B0B10');
    expect(rawTokens.colors.ocrBounding).toBe('#34D399');
    expect(rawTokens.colors.ocrScanline).toBe('#8B7DFF');
    expect(tailwindConfig.theme.extend.colors.cameraBackdrop).toBe('#0B0B10');
    expect(tailwindConfig.theme.extend.colors.ocrBounding).toBe('#34D399');
    expect(tailwindConfig.theme.extend.colors.ocrScanline).toBe('#8B7DFF');
  });

  // covers: AC-2
  it('keeps src/global.css to the three Tailwind v3 directives without :root hex literals', () => {
    const css = fs.readFileSync(path.join(ROOT_DIR, 'src/global.css'), 'utf8').trim();
    expect(css).toBe(
      '@tailwind base;\n@tailwind components;\n@tailwind utilities;'
    );
    expect(css).not.toContain(':root');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  // covers: AC-2
  it('merges conflicting NativeWind classes via cn() without dropping text colors', () => {
    expect(cn('px-2 bg-bgCanvas', 'bg-brand')).toBe('px-2 bg-brand');
    expect(cn('text-textPrimary', 'text-brand')).toBe('text-brand');
    expect(cn('p-4', false, undefined, 'p-6')).toBe('p-6');
  });

  // covers: AC-2
  it('locks light userInterfaceStyle, splash background, and Android adaptive icon color in app.config.ts', () => {
    const config = appConfigFactory({
      config: { name: 'Hearth', slug: 'hearth' },
    } as never);

    expect(config.userInterfaceStyle).toBe('light');
    expect(config.android?.adaptiveIcon?.backgroundColor).toBe('#3B28CC');

    const splashPlugin = config.plugins?.find(
      (entry) => Array.isArray(entry) && entry[0] === 'expo-splash-screen'
    );
    expect(splashPlugin).toEqual([
      'expo-splash-screen',
      expect.objectContaining({ backgroundColor: '#F7F8FA' }),
    ]);
  });

  // covers: AC-2
  it('contains zero hardcoded hex color literals in UI primitives and app routes', () => {
    const uiDir = path.join(ROOT_DIR, 'src/components/ui');
    const appDir = path.join(ROOT_DIR, 'src/app');
    const files = [
      ...fs.readdirSync(uiDir).map((f) => path.join(uiDir, f)),
      ...fs.readdirSync(appDir).map((f) => path.join(appDir, f)),
    ].filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'));

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    }
  });
});
