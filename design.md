---
name: hearth-design-system
source: extracted-from-prototype
prototype: "Hearth - Family Finance Prototype.html"
tokens: "Live runtime token values live in src/theme/tokens.json and src/theme/tokens.ts, bridged into tailwind.config.js."
character: "Warm, trustworthy light mode family finance aesthetic built on soft lavender surfaces, crisp hairline borders, periwinkle indigo primary actions, and tabular Manrope display numbers paired with Inter body copy."
contrast: "textPrimary on bgCanvas > 15:1; textSecondary on bgCanvas 4.8:1; textInverse on brand 7.5:1; incomeText on incomeTint 5.1:1; badgeWarnText on badgeWarnBg 6.4:1"
---

# Hearth Design System

## Build mandate

You are a senior product designer building Hearth as a calm, fast, trustworthy family finance product. Every screen ships as a complete product surface with clear hierarchy, real family finance copy, responsive narrow screen support down to 320pt width, and distinct loading, empty, error, and populated states. Never ship unstyled controls, hardcoded hex values outside `src/theme/tokens.json`, or touch targets smaller than 44pt by 44pt.

## Character and direction

Hearth pairs a high contrast periwinkle indigo brand accent (`#5B6BFF` to `#4338CA`) with elevated white cards on a soft lavender canvas (`#F4F5FB`). Hairline `#ECEEF5` borders and soft card shadows (`shadows.card`) define card structure, while soft colored glows (`boxShadow`) highlight the hero Safe to Spend card, primary CTAs, and the center `+` button. All financial figures align vertically using tabular digits (`tabular-nums`).

Dark mode is locked off in `app.config.ts` (`userInterfaceStyle: "light"`) for v1.

### Receipt scanner viewfinder tokens

Slice 5 dark camera viewfinder tokens from `Hearth - Family Finance Prototype.html` (`cameraBackdrop` `#0B0B10`, `ocrBounding` `#34D399`, `ocrScanline` `#8B7DFF`) live in `src/theme/tokens.json` for `ReceiptScannerModal` only; the rest of the app remains locked to light mode.

## Canonical tokens (light mode and receipt paper)

Live token literals live in `src/theme/tokens.json` and are reexported with `as const` types in `src/theme/tokens.ts` and mapped into `tailwind.config.js`.

### Colors

| Token | Value | Role |
|---|---|---|
| `bgCanvas` | `#F4F5FB` | App background canvas and splash background |
| `bgCard` | `#FFFFFF` | Card, input, segmented active pill, and toggle thumb surface |
| `borderSubtle` | `#ECEEF5` | 1px card, input, divider, and glass bar top border |
| `textPrimary` | `#111827` | Headings, body titles, toast fill |
| `textSecondary` | `#6B7280` | Metadata, captions, placeholders, inactive nav icons |
| `textInverse` | `#FFFFFF` | Text and icons on brand, avatar, toast, and dark overlay surfaces |
| `brand` | `#5B6BFF` | Primary CTA, active nav/segment/chip, hero gradient start, adaptive icon |
| `brandGradientEnd` | `#4338CA` | Hero gradient end stop |
| `brandTint` | `#EEF0FF` | Reminder banner, selected member/loan card, scan trigger fill |
| `brandTintBorder` | `#D9DCFF` | Banner border |
| `brandDashedBorder` | `#8E80F0` | Dashed scan receipt trigger border |
| `emerald` | `#10B981` | Healthy budget progress (< 80%), active toggle track |
| `amber` | `#F59E0B` | Warning budget progress (80% to 99%) |
| `coral` | `#F26D5B` | Over budget progress (>= 100%) and secondary member avatar |
| `incomeText` | `#047857` | Income amounts and `Auto-filled` pill text |
| `incomeTint` | `#D1FAE5` | Income / `Auto-filled` tag background |
| `expenseText` | `#C23A27` | Expense amounts and over budget label text |
| `surfaceMuted` | `#F2F3F7` | Category emoji tile background |
| `surfaceSubtle` | `#F0F1F5` | Soft button, segmented track, quick add chip, neutral badge |
| `trackMuted` | `#EEF0F4` | Default progress bar track |
| `grabber` | `#D5D8DF` | Bottom sheet drag handle |
| `toggleOff` | `#D1D5DB` | Inactive toggle switch track |
| `scrim` | `#00000066` | Modal and sheet backdrop scrim |
| `heroTrack` | `#00000033` | Progress bar track inside hero gradient card |
| `chipBadgeBg` | `#FFFFFF33` | Selected chip inline badge pill background |
| `badgeWarnBg` | `#FEF3C7` | `Due soon` badge background |
| `badgeWarnText` | `#92400E` | `Due soon` badge text |
| `badgeDangerBg` | `#FEE2E2` | `Overdue` / danger badge background |
| `glassSurface` | `#FFFFFFE6` | Android translucent bottom bar background |
| `glassIosTint` | `rgba(255, 255, 255, 0.45)` | iOS `BlurView` tint overlay |
| `surfaceDarkTranslucent` | `#FFFFFF26` | Circular translucent dark overlay icon button fill |
| `receiptPaper` | `#FBFBF8` | Receipt preview paper card background |
| `receiptInk` | `#222222` | Receipt preview monospace ink |
| `cameraBackdrop` | `#0B0B10` | Dark receipt camera viewfinder backdrop |
| `ocrBounding` | `#34D399` | Receipt OCR corner bracket and guide highlight |
| `ocrScanline` | `#8B7DFF` | Receipt OCR animated scanline accent |

### Typography scale and tabular figures

Display and heading variants use `Manrope` (700 Bold, 800 ExtraBold). UI body, metadata, and badges use `Inter` (400 Regular, 500 Medium, 600 SemiBold, 700 Bold). Receipt lines use system `Menlo` / `monospace`.

Typography sizes and line heights live in `AppText` via `src/theme/tokens.ts` JS style objects (never Tailwind `text-*` font size classes, so `tailwind-merge` never collides with `text-*` color utilities). When local fonts fail or exceed the `2000ms` load gate, `AppText` switches to system fonts with explicit `fontWeight`.

| Variant | Family | Size / Line Height | Weight | Scaling Cap |
|---|---|---|---|---|
| `amountInput` | `Manrope_800ExtraBold` | `46 / 52` | `800` | `1.35x` |
| `hero` | `Manrope_800ExtraBold` | `36 / 42` | `800` | `1.35x` |
| `stat` | `Manrope_800ExtraBold` | `26 / 32` | `800` | `1.35x` |
| `title` | `Manrope_800ExtraBold` | `22 / 28` | `800` | `1.35x` |
| `keypad` | `Manrope_700Bold` | `21 / 26` | `700` | OS default |
| `pillStat` | `Manrope_800ExtraBold` | `18 / 24` | `800` | OS default |
| `sectionHeading` | `Manrope_800ExtraBold` | `17 / 22` | `800` | OS default |
| `cta` | `Manrope_700Bold` | `16 / 22` | `700` | OS default |
| `body` | `Inter_400Regular` | `14 / 20` | `400` | OS default |
| `meta` | `Inter_500Medium` | `13 / 18` | `500` | OS default |
| `caption` | `Inter_600SemiBold` | `12 / 16` | `600` | OS default |
| `micro` | `Inter_600SemiBold` | `11 / 14` | `600` | OS default |
| `badgeMicro` | `Inter_700Bold` | `10 / 13` | `700` | OS default |
| `mono` | `Menlo` / `monospace` | `11 / 18` | `400` | OS default |

**Tabular figures rule**: Every currency, percentage, count, or aligned numeric value sets `tabular` on `AppText`, applying `fontVariant: ['tabular-nums']`.

### Spacing scale

| Token | Value (px) | Usage |
|---|---|---|
| `xs` | `4` | Tight icon/label gaps, segmented control padding |
| `sm` | `8` | Chip gaps, progress margins, stack spacing |
| `md` | `12` | Card vertical margin, row internal gaps |
| `lg` | `16` | Standard card padding, screen horizontal gutter |
| `xl` | `20` | Hero card padding, section vertical rhythm |
| `2xl` | `24` | Large section breaks |
| `gutter` | `16` | Screen horizontal gutter |
| `cardPad` | `16` | Default `Card` padding |
| `cardCompactY` | `4` | Compact list `Card` vertical padding |
| `cardCompactX` | `14` | Compact list `Card` horizontal padding |
| `minTouch` | `44` | Minimum interactive touch target width and height |
| `navBase` | `70` | Glass bar base height above bottom inset |
| `navMinBottom` | `16` | Minimum glass bar bottom padding |
| `navFabProtrusion` | `30` | Height of the center FAB above the glass bar |
| `screenHeaderMinHeight` | `44` | Minimum shared screen header height |

### Radii scale

| Token | Value (px) | Usage |
|---|---|---|
| `track` | `9` | Progress bars and sheet grabber |
| `select` | `12` | Compact inline select controls |
| `input` | `14` | Standard inputs and keypad buttons |
| `pillCard` | `16` | Summary stat pills, search input, loan cards |
| `cta` | `18` | Primary CTA button, banner, scan trigger |
| `card` | `20` | Standard cards |
| `hero` | `22` | Hero gradient card |
| `sheet` | `28` | Bottom sheet top corners |
| `full` | `9999` | Pills, chips, badges, avatars, segmented controls, toast |

### Shadows (`boxShadow` strings)

Shadows use React Native `style={{ boxShadow }}` strings directly (never NativeWind `shadow-*` classes). `HeroGradientCard` applies `shadows.hero` to an outer `View` wrapping an inner `overflow: 'hidden'` `LinearGradient` so iOS glows are never clipped.

| Token | Value | Usage |
|---|---|---|
| `card` | `0 4px 16px #1E293B0D` | Standard elevated white card shadow |
| `hero` | `0 12px 28px #4338CA33` | Hero gradient card glow |
| `fab` | `0 8px 20px #3B28CC66` | Elevated `+` FAB glow |
| `primaryCta` | `0 6px 16px #3B28CC44` | Primary full width CTA glow |
| `sheet` | `0 -10px 40px #00000033` | Bottom sheet top elevation |
| `segmentedActive` | `0 1px 4px #00000022` | Active segmented control tab |
| `toggleThumb` | `0 1px 3px #00000033` | Toggle switch circular thumb |

### Motion

| Token | Value | Usage |
|---|---|---|
| `progressMs` | `500` | Animated progress bar fill transition |
| `toggleMs` | `200` | Toggle switch thumb and track transition |
| `toastMs` | `300` | Toast slide enter/exit spring duration |
| `toastDurationMs` | `1800` | Toast auto dismiss timer |
| `pressScale` | `0.96` | Standard button press scale |
| `fabPressScale` | `0.92` | FAB press scale |

### Glass bar behavior

`GlassBar` sizes its height to `70 + Math.max(insets.bottom, 16)` with a `1px` `#EAECF0` (`borderSubtle`) top border and bottom padding `Math.max(insets.bottom, 16)`. On iOS it renders `expo-blur` `BlurView` (`tint="light"`, `intensity={80}`) layered with `rgba(255, 255, 255, 0.45)` (`glassIosTint`). On Android it renders an elevated translucent `#FFFFFFE6` (`glassSurface`) surface with `elevation: 8`. The centered 60pt FAB protrudes 30pt and uses higher layering than the bar.

## Component and usage rules (do's and don'ts)

- **Do** compose surfaces from `src/components/ui/index.ts` and style values from `src/theme/tokens.ts` or Tailwind theme classes.
- **Do** use `AppText` with `tabular` for every currency figure, percentage, or numeric column.
- **Do** keep every pressable control at least `44pt` by `44pt` (`minHeight: 44`, `minWidth: 44`, or `hitSlop`) with `accessibilityRole` and `accessibilityState`.
- **Do** use static literal class strings in NativeWind variant maps merged with `cn()`.
- **Don't** put hardcoded hex literals or raw spacing constants in components or screens.
- **Don't** add `text-*` font size classes to `tailwind.config.js` or `AppText` classNames.
- **Don't** mutate Reanimated shared values during React render (`reactCompiler: true`).

## Responsive and accessibility direction

Support viewports down to `320pt` wide without horizontal overflow: constrain text rows with `flexShrink: 1`, `minWidth: 0`, and `numberOfLines`, use horizontally scrollable `ChipGroup` strips for filter and category bars, and allow `SegmentedControl` labels to fit on one line (`adjustsFontSizeToFit`, `minimumFontScale={0.85}`). Respect reduced motion settings (`useReducedMotion`) in animated primitives.
