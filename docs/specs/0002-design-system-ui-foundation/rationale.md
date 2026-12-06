# Rationale: 0002. Design system and UI foundation

## Context

Hearth is currently at the post scaffold stage: `src/app/_layout.tsx` and `src/app/index.tsx` render only a minimal placeholder screen, `tailwind.config.js` has an empty `theme.extend` block, `src/global.css` holds default Tailwind directives, and `jest.config.js` has no native UI module mocks yet. Meanwhile, `Hearth - Family Finance Prototype.html` defines a complete visual language with exact colors, `Manrope` and `Inter` typography, tabular numbers, pill radii, colored glows, and a translucent bottom glass bar, and `docs/scope/scope.md` requires a `design.md` token reference plus base components with `44pt` minimum touch targets.

Two practical constraints shape how this foundation must work in the real project. First, several libraries already installed in `package.json` (`expo-linear-gradient`, `@gorhom/bottom-sheet`, and `react-native-reanimated`) accept raw JavaScript color, radius, and shadow values rather than NativeWind `className` utilities, and NativeWind v4 (`~4.2.7`) compiles `shadow-*` utilities to legacy gray elevation shadows that lose colored indigo glows. Second, the codebase lives at root `src/` (not `apps/mobile/` as originally drafted in spec `0001`), using Tailwind CSS v3 (`^3.4.19`) where `tailwind.config.js` uses synchronous Node `require()` and `tailwind-merge@^2.6.0` shares the `text-*` namespace between custom font sizes and colors.

Without a deliberate design system foundation now, Slices 1 through 7 will duplicate raw hex strings, break colored shadows or class merging, and repeat platform bugs around Android blur performance, `44pt` hit targets, and clipped dynamic font scaling.

## Options considered

### Option 1: JSON plus TypeScript token bridge with NativeWind v4 and `design.md`

Record all tokens in `design.md`, store raw token literals in `src/theme/tokens.json` imported by both `tailwind.config.js` and typed `src/theme/tokens.ts`, keep `src/global.css` as the three Tailwind v3 directives for light mode v1, load bundled `Manrope` and `Inter` locally via `useFonts` with a `2000ms` fallback context, use `lucide-react-native` (`react-native-svg`) for icons, and export 18 base primitives from `src/components/ui/index.ts` verified by a `__DEV__` showcase route and Jest tests.

**Pros**:
- Single JSON token file feeds both `tailwind.config.js` (zero Node TypeScript require failures) and typed JS style objects (`LinearGradient`, `BottomSheet`, `Reanimated`, `boxShadow`) with zero duplicated hex values.
- Keeping `AppText` font sizes in `tokens.ts` style objects rather than custom Tailwind `text-*` font size classes prevents `tailwind-merge@^2.6.0` from stripping text color utilities.
- `BlurView` (`intensity={80}` with light `rgba(255, 255, 255, 0.45)` tint) on iOS paired with `#FFFFFFE6` fallback on Android keeps the glass bar crisp without hiding iOS blur or hurting Android frame rates.

**Cons**:
- Adding `react-native-svg` introduces a native dependency that requires rebuilding the custom Expo development client.
- Two styling mechanisms coexist (NativeWind classes for layout/surfaces and JS token objects for typography scale, gradients, `boxShadow`, and sheets), requiring discipline to import only from `src/theme/tokens.ts`.

### Option 2: CSS variables and Tailwind config only, with system fonts and bundled icons

Keep tokens strictly as CSS custom properties in `src/global.css` and `tailwind.config.js`, use platform system fonts (`SF Pro` / `Roboto`) and `@expo/vector-icons` (`Feather`) to avoid adding native or font dependencies, and duplicate hex values when `LinearGradient` or `BottomSheet` requires JS strings.

**Pros**:
- Zero new packages and no custom dev client rebuild required.
- Pure CSS variable theming aligns tightly with NativeWind v4 web style workflows.

**Cons**:
- Duplicating colors and shadows for `LinearGradient` and `@gorhom/bottom-sheet` invites token drift across slices.
- Skipping `Manrope` and `Inter` loses the prototype visual hierarchy and weight contrast (`800` ExtraBold display figures vs `400` to `600` body copy).

### Option 3: Pure TypeScript `StyleSheet` design system (bypassing NativeWind for primitives)

Define `src/theme/tokens.ts` and build all base UI primitives using React Native `StyleSheet.create` instead of NativeWind classes, leaving NativeWind only for screen layout wrappers.

**Pros**:
- Zero Tailwind scanner or class merging edge cases inside primitives.
- Full TypeScript autocomplete on every style property with no CSS build step.

**Cons**:
- Cuts against the NativeWind v4 stack already configured in `AGENTS.md`, `babel.config.js`, `metro.config.js`, and `styling-nativewind-v4-expo`.
- Forces screen authors to mix `StyleSheet` overrides with `className` utilities when composing primitives.

## Rationale

Option 1 fits Hearth's constraints best because it preserves NativeWind v4 as the primary styling workflow (already wired in `metro.config.js` and `babel.config.js`) while solving the real integration traps around `tailwindcss/loadConfig`, `tailwind-merge@^2.6.0`, and colored glows. Putting raw values in `src/theme/tokens.json` lets `tailwind.config.js` consume them via plain Node `require` with zero TypeScript transpilation errors, while `src/theme/tokens.ts` reexports them `as const` for full TypeScript checking in JS components. Keeping `src/global.css` to the three `@tailwind` directives avoids duplicating `:root` hex values while `userInterfaceStyle` is locked to `"light"`.

Loading `@expo-google-fonts/manrope` and `@expo-google-fonts/inter` via `useFonts` in `src/app/_layout.tsx` uses local Metro bundled `.ttf` assets offline without PostScript name mismatches across iOS and Android, and pairing it with a `2000ms` timer and `ThemeFontContext` guarantees `AppText` falls back safely to system fonts with explicit `fontWeight`. Choosing `lucide-react-native` costs one native dev client rebuild for `react-native-svg`, which is a one time setup cost paid cleanly in the Foundation phase before Slices 1 to 7 begin.

Applying `shadows.*` directly through React Native `boxShadow` style objects (and wrapping `HeroGradientCard`'s `LinearGradient` in an outer shadow `View`) preserves the prototype's colored indigo glows (`#3B28CC33`, `#3B28CC66`) under New Architecture instead of NativeWind's gray elevation compilation.

## Prototype token inventory

Extracted from `Hearth - Family Finance Prototype.html` (`:root` variables and CSS rules) to seed `design.md` and `src/theme/tokens.json` (Slice 5 dark camera viewfinder tokens `.cam`, `#0B0B10`, `#34D399`, `#8B7DFF`, `#FBBF24` are explicitly deferred to Spec 10):

| Category | Token Name | Prototype Value | Usage |
|---|---|---|---|
| Color | `bgCanvas` (`--bg`) | `#F7F8FA` | Default screen background, splash background, FAB border cutout |
| Color | `bgCard` (`--card`) | `#FFFFFF` | Card, pill, input, chip, and bottom sheet surface |
| Color | `borderSubtle` (`--bd`) | `#EAECF0` | Card hairline border, row dividers, top nav border |
| Color | `textPrimary` (`--tx`) | `#111827` | Primary headings, amounts, body labels, toast fill |
| Color | `textSecondary` (`--sl`) | `#6B7280` | Captions, muted labels, inactive tabs, placeholders |
| Color | `brand` (`--br`) | `#3B28CC` | Primary CTA, active tab/chip, FAB, hero gradient start, adaptive icon bg |
| Color | `brandGradientEnd` | `#5B46E8` | Hero card `135deg` gradient end |
| Color | `brandTint` | `#EEF0FF` | Reminder banner, scan trigger fill, active member pill, role badge |
| Color | `brandTintBorder` | `#D9DCFF` | Reminder banner border |
| Color | `brandDashedBorder` | `#8E80F0` | Scan receipt dashed trigger border |
| Color | `emerald` (`--em`) | `#10B981` | Healthy budget bar (`< 80%`), loan payoff bar, active toggle |
| Color | `amber` (`--am`) | `#F59E0B` | Warning budget bar (`80% to 99%`) |
| Color | `coral` (`--co`) | `#F26D5B` | Over budget bar (`>= 100%`), secondary member avatar |
| Color | `incomeText` (`--inT`) | `#047857` | Positive amounts and `'Auto-filled'` tag text |
| Color | `incomeTint` | `#D1FAE5` | `'Auto-filled'` tag background |
| Color | `expenseText` (`--exT`) | `#C23A27` | Negative amounts and over budget label text |
| Color | `surfaceMuted` | `#F2F3F7` | Category icon square (`40x40px`) |
| Color | `surfaceSubtle` | `#F0F1F5` | Segmented control track, quick amount chips, date chip |
| Color | `trackMuted` | `#EEF0F4` | Progress bar background track |
| Color | `grabber` | `#D5D8DF` | Bottom sheet grabber pill |
| Color | `toggleOff` | `#D1D5DB` | Inactive toggle switch track |
| Color | `scrim` | `#00000066` | Bottom sheet and modal backdrop scrim |
| Color | `heroTrack` | `#00000033` | Hero progress bar track |
| Color | `chipBadgeBg` | `#FFFFFF33` | Inline tag badge inside active chip |
| Color | `badgeWarnBg` / `badgeWarnText` | `#FEF3C7` / `#92400E` | `'Due soon'` pill badge |
| Color | `glassSurface` | `#FFFFFFE6` | Android bottom bar translucent surface (`90%` white) |
| Color | `glassIosTint` | `rgba(255, 255, 255, 0.45)` | Light translucent tint inside iOS `BlurView` |
| Color | `receiptPaper` / `receiptInk` | `#FBFBF8` / `#222222` | Receipt paper preview card and text |
| Typography | `amountInput` / `hero` | `Manrope 800 · 46/52px` / `36/42px` | Quick Add amount and Safe to Spend hero (`tabular-nums`, max `1.35x` scale) |
| Typography | `stat` / `title` / `keypad` | `Manrope 800 · 26/32px` / `22/28px` / `700 · 21/26px` | Summary big stats, screen titles, keypad digits |
| Typography | `pillStat` / `sectionHeading` / `cta` | `Manrope 800 · 18/24px` / `17/22px` / `700 · 16/22px` | Summary pills, section headings, primary CTA label |
| Typography | `body` / `meta` / `caption` | `Inter 400 · 14/20px` / `500 · 13/18px` / `600 · 12/16px` | Body copy, subtitles, form labels |
| Typography | `micro` / `badgeMicro` / `mono` | `Inter 600 · 11/14px` / `700 · 10/13px` / `Mono · 11/18px` | Tab labels, inline badges, receipt paper preview |
| Spacing | `xs` .. `2xl`, `gutter`, `minTouch` | `4, 8, 12, 16, 20, 24`, `16`, `44` | 4pt grid, screen gutters, touch floor |
| Radii | `track` .. `full` | `9, 12, 14, 16, 18, 20, 22, 28, 9999` | Progress track through full pill radii |
| Shadows | `hero` / `fab` / `primaryCta` / `sheet` / `segmentedActive` / `toggleThumb` | `0 10px 24px #3B28CC33`, `0 8px 20px #3B28CC66`, `0 6px 16px #3B28CC44`, `0 -10px 40px #00000033`, `0 1px 4px #00000022`, `0 1px 3px #00000033` | Applied strictly via RN `style={{ boxShadow }}` |
| Motion | `progressMs` / `toggleMs` / `toastMs` / `toastDurationMs` | `500ms` / `200ms` / `300ms` / `1800ms` | Progress fill, toggle slide, toast entrance and auto hide |
