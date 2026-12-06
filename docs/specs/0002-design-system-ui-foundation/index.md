# 0002. Design system and UI foundation

**Date**: 2026-12-06
**Status**: In Progress

## Summary

Hearth turns the visual style from `Hearth - Family Finance Prototype.html` into a shared design document (`design.md`), one JSON plus TypeScript token bridge, and 18 reusable base UI components. Every number uses fixed width digits (`tabular-nums`) so amounts align cleanly, and every button or control meets a `44pt` minimum touch size. This gives every screen one shared look and feel before feature slices are built.

## Requirements

**User stories**:
- As a household member, I want numbers, badges, and buttons to look crisp, readable, and easy to tap on iOS and Android so logging expenses feels fast and trustworthy.
- As a developer building feature slices, I want one shared token source and tested base UI primitives so screens stay consistent without duplicating colors, spacing, or shadows.

**Acceptance criteria**:
- **AC-1**: `design.md` at the repository root records every light mode and receipt paper token from `Hearth - Family Finance Prototype.html` (palette, semantic text and status colors, `Manrope` and `Inter` typography scale with line heights, tabular figures rule, spacing, radii, shadows, motion, and glass bar behavior), while explicitly deferring Slice 5 dark camera viewfinder tokens (`#0B0B10`, `#34D399`, `#8B7DFF`) to the Receipt OCR spec.
- **AC-2**: `src/theme/tokens.json` feeds both `src/theme/tokens.ts` (typed `as const` exports) and `tailwind.config.js` with zero hardcoded palette hex values inside UI primitives, `src/global.css` stays clean with the three Tailwind v3 directives (no duplicated `:root` hex variables), `src/theme/cn.ts` uses `tailwind-merge@^2.6.0` cleanly without `text-*` size/color collisions, and `app.config.ts` locks `userInterfaceStyle` to `"light"`, splash background to `#F7F8FA`, and Android adaptive icon background to `#3B28CC`.
- **AC-3**: Bundled `Manrope` (700, 800) and `Inter` (400, 500, 600, 700) fonts load locally via `useFonts` in `src/app/_layout.tsx` with zero network fetch, and `SplashScreen` hides immediately on load or error (or within at most `2000ms` on stall) and passes `fontFallback` via React context so `AppText` switches cleanly to system fonts with explicit `fontWeight`.
- **AC-4**: Numeric and currency text rendered through `AppText` (`tabular` enabled) applies `fontVariant: ['tabular-nums']`, and large display variants (`amountInput`, `hero`, `stat`, `title`) cap OS font scaling at `maxFontSizeMultiplier={1.35}` so hero cards do not clip.
- **AC-5**: Every interactive primitive (`Button`, `IconButton`, `Chip`, `ToggleSwitch`, `SegmentedControl`, `AvatarStack` when pressable) enforces at least a `44pt` by `44pt` touch target (`minHeight: 44`, `minWidth: 44`, or `hitSlop`) and exposes proper accessibility roles and states (`disabled`, `selected`, `checked`).
- **AC-6**: All 18 base UI primitives exported from `src/components/ui/index.ts` (`AppText`, `Screen`, `Card`, `HeroGradientCard`, `Button`, `IconButton`, `Chip`, `ChipGroup`, `Badge`, `Avatar`, `AvatarStack`, `ProgressBar`, `TextInputField`, `ToggleSwitch`, `SegmentedControl`, `GlassBar`, `Toast`, `Icon`) handle narrow screens (`<= 360pt` width) cleanly using `flexShrink`, `numberOfLines` truncation, and horizontally scrollable chip strips.
- **AC-7**: `GlassBar` sizes to `70 + Math.max(insets.bottom, 14)` and renders an `expo-blur` `BlurView` (`tint="light"`, `intensity={80}`, `rgba(255, 255, 255, 0.45)` overlay) on iOS and an elevated translucent `#FFFFFFE6` fallback surface (`elevation: 8`) on Android, both with a `1px` `#EAECF0` top border.
- **AC-8**: Colored glow and elevation shadows (`hero`, `fab`, `primaryCta`, `sheet`, `segmentedActive`, `toggleThumb`) use React Native `style={{ boxShadow }}` token strings directly (never NativeWind `shadow-*` classes), and `HeroGradientCard` wraps `LinearGradient` (`overflow: 'hidden'`) inside an outer shadow `View` so iOS glows are never clipped.
- **AC-9**: A development only showcase route (`src/app/design-system.tsx`, guarding `!__DEV__` with `<Redirect href="/" />` and linked from `src/app/index.tsx` only when `__DEV__` is true) renders every color swatch, font weight, tabular column, glass bar, and primitive state, and Jest plus RNTL tests (with `jest.setup.ts` native module mocks) verify token parity, touch targets, tabular figures, font timeout fallback, and interactive states.

## Decision

**Chosen option**: Option 1: JSON plus TypeScript token bridge with NativeWind v4 and `design.md`

We will record the canonical design specification in `design.md`, store raw token literals in `src/theme/tokens.json` imported by both `tailwind.config.js` and typed `src/theme/tokens.ts`, keep `src/global.css` to the three Tailwind directives, load bundled `Manrope` and `Inter` via `useFonts` with a `2000ms` fallback context, install `lucide-react-native` (with `react-native-svg`) for `2px` stroke icons, and export 18 base primitives from `src/components/ui/index.ts` verified through a `__DEV__` showcase route and Jest tests.

**Implementation skills**: `expo-design-system` (`expo/skills`, `.agents/skills/expo-design-system/`) · `styling-nativewind-v4-expo` (`tristanmanchester/agent-skills`, `.agents/skills/styling-nativewind-v4-expo/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:
Not applicable. This foundation defines visual tokens and stateless or controlled UI primitives with no SQLite tables or Firestore collections.

**State transitions**:
- **Font loading gate** (`src/app/_layout.tsx`): `loading` (splash held) -> `loaded` (hides splash, `fontFallback: false`) | `error` (hides splash immediately on `useFonts` error, `fontFallback: true`) | `timedOut` (hides splash at `2000ms`, `fontFallback: true`).
- **Toast feedback** (`Toast`): `hidden` (`translateY: -(insets.top + 80)`, `pointerEvents: 'none'`) -> `visible` (`translateY: 0`, spring `300ms`) -> `hidden` (auto dismiss `1800ms` timer, reset whenever `message` updates while visible, and cleared on unmount).

**Token architecture** (`src/theme/tokens.json` -> `src/theme/tokens.ts` and `tailwind.config.js`):
- **Colors**: `bgCanvas` (`#F7F8FA`), `bgCard` (`#FFFFFF`), `borderSubtle` (`#EAECF0`), `textPrimary` (`#111827`), `textSecondary` (`#6B7280`), `brand` (`#3B28CC`), `brandGradientEnd` (`#5B46E8`), `brandTint` (`#EEF0FF`), `brandTintBorder` (`#D9DCFF`), `brandDashedBorder` (`#8E80F0`), `emerald` (`#10B981`), `amber` (`#F59E0B`), `coral` (`#F26D5B`), `incomeText` (`#047857`), `incomeTint` (`#D1FAE5`), `expenseText` (`#C23A27`), `surfaceMuted` (`#F2F3F7`), `surfaceSubtle` (`#F0F1F5`), `trackMuted` (`#EEF0F4`), `grabber` (`#D5D8DF`), `toggleOff` (`#D1D5DB`), `scrim` (`#00000066`), `heroTrack` (`#00000033`), `chipBadgeBg` (`#FFFFFF33`), `badgeWarnBg` (`#FEF3C7`), `badgeWarnText` (`#92400E`), `glassSurface` (`#FFFFFFE6`), `glassIosTint` (`rgba(255, 255, 255, 0.45)`), `receiptPaper` (`#FBFBF8`), `receiptInk` (`#222222`).
- **Spacing**: `xs: 4`, `sm: 8`, `md: 12`, `lg: 16`, `xl: 20`, `2xl: 24`, `gutter: 16`, `cardPad: 16`, `cardCompactY: 4`, `cardCompactX: 14`, `minTouch: 44`, `navBase: 70`, `navMinBottom: 14`.
- **Radii**: `track: 9`, `select: 12`, `input: 14`, `pillCard: 16`, `cta: 18`, `card: 20`, `hero: 22`, `sheet: 28`, `full: 9999`.
- **Shadows (`boxShadow` strings)**: `hero` (`0 10px 24px #3B28CC33`), `fab` (`0 8px 20px #3B28CC66`), `primaryCta` (`0 6px 16px #3B28CC44`), `sheet` (`0 -10px 40px #00000033`), `segmentedActive` (`0 1px 4px #00000022`), `toggleThumb` (`0 1px 3px #00000033`).
- **Motion**: `progressMs: 500`, `toggleMs: 200`, `toastMs: 300`, `toastDurationMs: 1800`, `pressScale: 0.96`, `fabPressScale: 0.92`.
- **Typography variants (`AppText` JS style objects, never Tailwind `text-*` font sizes)**: `amountInput` (`Manrope`, `46/52`, `800`), `hero` (`Manrope`, `36/42`, `800`), `stat` (`Manrope`, `26/32`, `800`), `title` (`Manrope`, `22/28`, `800`), `keypad` (`Manrope`, `21/26`, `700`), `pillStat` (`Manrope`, `18/24`, `800`), `sectionHeading` (`Manrope`, `17/22`, `800`), `cta` (`Manrope`, `16/22`, `700`), `body` (`Inter`, `14/20`, `400`), `meta` (`Inter`, `13/18`, `500`), `caption` (`Inter`, `12/16`, `600`), `micro` (`Inter`, `11/14`, `600`), `badgeMicro` (`Inter`, `10/13`, `700`), `mono` (`Menlo/monospace`, `11/18`, `400`).

**API surface** (exported theme and component interfaces in `src/theme/` and `src/components/ui/index.ts`):
| Module / Primitive | Exported Surface | Key Inputs / Props | Outputs / Behavior | Invariants / Key Errors |
|---|---|---|---|---|
| `src/theme/tokens.ts` | `tokens`, `colors`, `typography`, `spacing`, `radii`, `shadows`, `motion` | Typed `const` reexport of `tokens.json` | Used by JS style props (`LinearGradient`, `BottomSheet`, `Reanimated`, `AppText`) | Zero duplicate hex literals outside `tokens.json` |
| `src/theme/font-context.tsx` | `ThemeFontProvider`, `useThemeFont()` | `{ fontFallback: boolean }` | Provides loaded vs system fallback font state | When `fontFallback` is true, `AppText` switches to system family + explicit `fontWeight` |
| `src/theme/cn.ts` | `cn(...inputs)` | Class strings (`string \| false \| undefined`) | Merged Tailwind v3 classes via `tailwind-merge@^2.6.0` | Safe with custom Tailwind colors because font sizes live in `AppText` styles, not `text-*` classes |
| `AppText` | `<AppText />` | `variant`, `weight?` (`regular \| medium \| semibold \| bold \| extrabold`), `tone?` (`primary \| secondary \| brand \| income \| expense \| inverse \| warning`), `tabular?`, `numberOfLines?` | Styled `Text` omitting `fontWeight` on static `@expo-google-fonts` faces and applying `fontWeight` on fallback | `tabular-nums` when `tabular` is true; `maxFontSizeMultiplier={1.35}` on `amountInput`, `hero`, `stat`, `title` |
| `Screen` | `<Screen />` | `scroll?`, `edges?`, `contentClassName?` | `SafeAreaView` + `#F7F8FA` canvas (`16px` horizontal gutter) | Reuses Expo Router root safe area provider |
| `Card` | `<Card />` | `padding?: 'default' \| 'compact' \| 'none'`, `className?`, `style?` | `#FFFFFF` surface, `20px` radius, `1px` `#EAECF0` border | `default`: `16px`, `compact`: `4px` vertical / `14px` horizontal, `none`: `0px` |
| `HeroGradientCard` | `<HeroGradientCard />` | `children`, `style?` | Outer `View` (`boxShadow: shadows.hero`, `borderRadius: 22`) wrapping `LinearGradient` (`#3B28CC` to `#5B46E8`, `overflow: 'hidden'`, `20px` padding) | Outer shadow wrapper prevents iOS `clipsToBounds` clipping |
| `Button` | `<Button />` | `variant` (`primary \| pill \| secondary \| soft \| text`), `label`, `onPress`, `disabled`, `loading`, `accessibilityLabel?` | `Pressable` (`44pt` min height; `primary` `54px` `#3B28CC` + `primaryCta` shadow; `pill` `44px` `#3B28CC`; `secondary` `#FFFFFF` + `#EAECF0` border; `soft` `#F0F1F5`; `text` transparent `#3B28CC`) | Shows `ActivityIndicator` on `loading` while keeping label width/accessibility; `opacity: 0.9` + scale `0.96` active |
| `IconButton` | `<IconButton />` | `variant` (`ghost \| fab \| surface \| dark`), `icon`, `onPress`, `disabled?`, `accessibilityLabel` | `Pressable` (`ghost` `44x44`; `fab` `60x60` `#3B28CC` + `4px` `#F7F8FA` border + `shadows.fab`; `surface` `44x44` `#FFFFFF`; `dark` `44x44` `#FFFFFF26`) | Always `>= 44pt` by `44pt`; `fab` active scale `0.92` |
| `Chip` / `ChipGroup` | `<Chip />`, `<ChipGroup />` | `label`, `emoji?`, `avatar?`, `badge?`, `selected?`, `onPress` | `44pt` min height `9999px` pill inside horizontal `ScrollView` | Active `#3B28CC` fill (`#FFFFFF` text) or `#EEF0FF` tint when `avatar` is set; `numberOfLines={1}` + max width guard |
| `Badge` | `<Badge />` | `label`, `tone` (`warning \| brand \| income \| neutral`) | Compact pill (`Due soon`, `Admin`, `Auto-filled`) | `#FEF3C7`/`#92400E`, `#EEF0FF`/`#3B28CC`, `#D1FAE5`/`#047857`, `#F0F1F5`/`#6B7280` |
| `Avatar` / `AvatarStack` | `<Avatar />`, `<AvatarStack />` | `Avatar`: `initial`, `color`, `size` (`sm` 24/10px/1px ring, `md` 30/12px/2px ring, `lg` 44/16px/0px); `AvatarStack`: `items`, `max?` (default 3), `onPress?` | Circular badge; stack overlaps by `-10px` with `+N` overflow pill when `items.length > max` | Renders static `View` if `onPress` omitted, or `Pressable` (`minWidth: 44`, `minHeight: 44`) when `onPress` given |
| `ProgressBar` | `<ProgressBar />` | `progress` (0 to 1+), `tone` (`auto \| brand \| emerald \| amber \| coral`), `variant` (`default \| hero`) | `8px` height (`9px` radius) track (`#EEF0F4`, or `#00000033` in `hero`) with Reanimated fill | `auto`: `< 0.8` emerald, `>= 0.8 && < 1` amber, `>= 1` coral; clamps `0%` to `100%`; supports `width` percentage without requiring `onLayout` in Jest; `accessibilityRole="progressbar"` |
| `TextInputField` | `<TextInputField />` | `value`, `onChangeText`, `placeholder`, `variant` (`default \| search`), `accessibilityLabel` | `48px` min height `#FFFFFF` input, `1px` `#EAECF0` border | Radius `14px` (`default`) or `16px` (`search`); `placeholderTextColor` `#6B7280` |
| `ToggleSwitch` | `<ToggleSwitch />` | `label`, `value: boolean`, `onValueChange`, `disabled?` | `48px` min height row (`flexShrink: 1` label) + `46x28px` track (`#D1D5DB` / `#10B981`) and `22px` thumb (`shadows.toggleThumb`) | `accessibilityRole="switch"`, `accessibilityState={{ checked: value, disabled }}` |
| `SegmentedControl` | `<SegmentedControl />` | `options: readonly { key: T; label: string }[]`, `value: T`, `onChange` | `#F0F1F5` pill track (`4px` pad) with `#FFFFFF` active segment (`shadows.segmentedActive`) | Container `accessibilityRole="tablist"`, items `accessibilityRole="tab"`, `minHeight: 44`, `numberOfLines={1}` + `adjustsFontSizeToFit` (`minimumFontScale={0.85}`) |
| `GlassBar` | `<GlassBar />` | `children`, `style?`, `className?` | Bottom bar height `70 + Math.max(insets.bottom, 14)`, `1px` `#EAECF0` top border | iOS: `BlurView` (`tint="light"`, `intensity={80}`) + `rgba(255, 255, 255, 0.45)`; Android: `#FFFFFFE6` + `elevation: 8` |
| `Toast` | `<Toast />` | `message: string \| null`, `onDismiss` | Floating `#111827` pill (`9999px` radius) at `insets.top + 8`, max width `90%` (`numberOfLines={2}`) | Slides from `-(insets.top + 80)`; resets `1800ms` timer when `message` updates; `accessibilityRole="alert"`, `accessibilityLiveRegion="polite"` |
| `Icon` | `<Icon />` | `name`, `size?` (default `22`), `color?`, `strokeWidth?` (default `2`) | `lucide-react-native` vector mapped by key | `home -> Home`, `budgets -> PieChart`, `loans -> Landmark`, `activity -> ReceiptText`, `plus -> Plus`, `camera -> Camera`, `close -> X`, `image -> Image`, `receipt -> ScrollText` |

**Value sourcing** (every value each primitive or token produces traces to a named source):
| Action / Primitive | Value produced / displayed | Source |
|---|---|---|
| Token definitions (`tokens.json`, `design.md`) | Hex palette, spacing, radii, `boxShadow` strings, motion durations, font sizes/line heights | Extracted from `Hearth - Family Finance Prototype.html` (`:root` CSS vars and component CSS rules), with line heights settled in Spec 0002 |
| Typography rendering (`AppText`, `_layout.tsx`) | `Manrope_700Bold`, `Manrope_800ExtraBold`, `Inter_400Regular`, `Inter_500Medium`, `Inter_600SemiBold`, `Inter_700Bold` | Bundled `@expo-google-fonts/manrope` and `@expo-google-fonts/inter` via `useFonts`, plus `ThemeFontContext` fallback flag |
| Display font scale cap (`AppText`) | `maxFontSizeMultiplier = 1.35` on `amountInput`, `hero`, `stat`, `title` | Product requirement from design decision (`Stage a`); body copy uses OS scale |
| Font timeout fallback (`_layout.tsx`) | `2000ms` timer or immediate `fontError`, then `Platform.select({ ios: 'System', android: 'Roboto' })` + `fontWeight` | Edge case decision (`Stage f`) |
| Safe area spacing (`Screen`, `GlassBar`, `Toast`) | Top and bottom inset pixels | `useSafeAreaInsets()` from `react-native-safe-area-context` (root provider supplied by Expo Router) |
| Glass surface behavior (`GlassBar`) | Blur vs translucent solid fallback | `Platform.OS === 'ios'` uses `expo-blur` `BlurView` + `glassIosTint`; Android uses `glassSurface` (`#FFFFFFE6`) + `elevation: 8` |
| Progress threshold color (`ProgressBar`) | `#10B981`, `#F59E0B`, `#F26D5B` (or `#FFFFFF` in `hero`) | Derived from `progress` ratio (`< 0.8`, `0.8 <= p < 1.0`, `>= 1.0`) and `variant` prop |
| Touch target padding (`Button`, `IconButton`, `Chip`, `AvatarStack`) | Minimum `44pt` by `44pt` hit box | Enforced by component `minHeight: 44`, `minWidth: 44`, and `hitSlop` on compact visuals |

**Key invariants**:
- Light mode is locked in `app.config.ts` (`userInterfaceStyle: "light"`) for v1.
- Every interactive primitive preserves a `>= 44pt` touch area even when the visual icon or avatar stack is `24px` to `30px` wide.
- NativeWind classes are always static literal strings in variant maps, and `AppText` sizes come from `tokens.ts` JS style objects so `tailwind-merge@^2.6.0` never drops text colors.
- Reanimated primitives (`ProgressBar`, `ToggleSwitch`, `Toast`) never mutate `.value` during React render (React Compiler safe under `experiments.reactCompiler: true`).
- `src/app/design-system.tsx` guards `!__DEV__` directly inside the route component (`<Redirect href="/" />`) in addition to hiding the link on `src/app/index.tsx`.

**Security model**:
Not applicable. These primitives render local UI only and handle no authentication, network calls, or sensitive storage.

**Critical test scenarios**:
- Happy path: Every primitive renders with `tokens.ts` styles, `AppText` applies `tabular-nums` on currency text, and `ProgressBar` picks emerald (`0.5`), amber (`0.85`), and coral (`1.1`) tones (plus `hero` inverse white track/fill), verifies **AC-2**, **AC-4**, **AC-6**.
- Touch target and accessibility check: `Button`, `IconButton`, `Chip`, `ToggleSwitch`, `SegmentedControl` (`tablist`/`tab`), and `AvatarStack` pass `>= 44pt` minimum layout/hitSlop assertions and expose `disabled`, `selected`, and `checked` states, verifies **AC-5**.
- Font loading failure and timeout: Simulated `useFonts` error hides `SplashScreen` immediately and timeout > `2000ms` hides `SplashScreen` and sets `fontFallback` so `AppText` renders with system fonts and explicit `fontWeight` without crashing, verifies **AC-3**.
- Platform, shadow, and narrow viewport behavior: `GlassBar` renders `BlurView` when `Platform.OS === 'ios'` and `#FFFFFFE6` fallback `View` when `Platform.OS === 'android'`, `HeroGradientCard` wraps `LinearGradient` in an outer shadow `View`, `Toast` resets timer on message change, and long labels truncate without overflowing a `320px` width, verifies **AC-6**, **AC-7**, **AC-8**.
- Showcase route gating: `src/app/index.tsx` hides the UI Showcase trigger when `__DEV__` is false, and `src/app/design-system.tsx` redirects when `__DEV__` is false while rendering all token swatches and primitive states when `__DEV__` is true, verifies **AC-9**.

## Build plan

Ordered in `Tracer Bullet` vertical slices so a live token showcase runs end to end early, then thickens with interactive controls, specialized surfaces, and automated tests:

1. **Record tokens and install dependencies**: Write `design.md` with every light UI and receipt paper token (explicitly deferring Slice 5 dark camera tokens), install `@expo-google-fonts/manrope`, `@expo-google-fonts/inter`, `lucide-react-native`, `react-native-svg`, and `tailwind-merge@^2.6.0`, and update `app.config.ts` (`userInterfaceStyle: 'light'`, splash `#F7F8FA`, adaptive icon `#3B28CC`), satisfies **AC-1**, **AC-2**, **AC-3**.
2. **Build the JSON plus TypeScript token bridge**: Create `src/theme/tokens.json`, `src/theme/tokens.ts`, `src/theme/font-context.tsx`, and `src/theme/cn.ts`, wire `tokens.json` into `tailwind.config.js` (colors, spacing, radii without custom `text-*` size keys), and keep `src/global.css` clean, satisfies **AC-1**, **AC-2**, **AC-8**.
3. **Stand up the thin end to end UI thread**: Wire `useFonts` + `2000ms` `SplashScreen` fallback and `ThemeFontProvider` in `src/app/_layout.tsx` (updating `__tests__/app/_layout.test.tsx`), build `AppText`, `Screen`, `Card`, `Icon`, and `src/components/ui/index.ts`, create `src/app/design-system.tsx` (with `!__DEV__` redirect), and add the `__DEV__` link on `src/app/index.tsx`, satisfies **AC-3**, **AC-4**, **AC-6**, **AC-9**.
4. **Build interactive input and selection primitives**: Implement `Button`, `IconButton`, `Chip`, `ChipGroup`, `Badge`, `Avatar`, `AvatarStack`, `TextInputField`, `ToggleSwitch`, and `SegmentedControl` with `44pt` touch targets, narrow viewport truncation, and accessibility roles/states, then add them to `src/app/design-system.tsx`, satisfies **AC-5**, **AC-6**, **AC-9**.
5. **Build specialized surfaces and feedback primitives**: Implement `HeroGradientCard` (outer shadow `View` + `LinearGradient`), animated `ProgressBar` (React Compiler safe, `default` and `hero` variants), platform aware `GlassBar`, and `Toast` (timer reset and safe offscreen offset), then complete `src/app/design-system.tsx`, satisfies **AC-6**, **AC-7**, **AC-8**, **AC-9**.
6. **Add Jest setup mocks and verify checks**: Create `jest.setup.ts` and configure `jest.config.js` mocks (`react-native-reanimated`, `react-native-safe-area-context`, `expo-blur`, `expo-linear-gradient`, `react-native-svg`, `expo-font`), add Jest + RNTL tests covering token parity, `44pt` touch targets, `tabular-nums`, font fallback, platform `GlassBar`, and primitive states, and run `npm run lint`, `npm run typecheck`, and `npx jest`, satisfies **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**, **AC-9**.

## Consequences

**Positive**:
- Every later slice (Navigation Shell, Quick Add, Budgets, Loans, Family Hub) builds rapidly from tested, prototype matched components.
- Single `src/theme/tokens.json` plus `tokens.ts` source prevents hex and spacing drift across Tailwind, `LinearGradient`, `BottomSheet`, and `Reanimated` while staying safe for Node and IDE Tailwind loaders.
- `44pt` touch targets, tabular numbers, `1.35x` display scaling caps, and offline font fallback are baked into primitives by default.

**Negative / tradeoffs**:
- Installing `react-native-svg` adds a native module, requiring a custom Expo development client rebuild (local Android or EAS Build) before running on device, despite spec `0001` aiming to minimize mid slice native rebuilds.
- Locking `userInterfaceStyle: "light"` defers dark mode visual polish until a later slice, even though semantic token names make adding it straightforward later.
- Using React Native `boxShadow` strings relies on New Architecture (`newArchEnabled` default in Expo SDK 58 / RN 0.88); colored shadow fidelity on older Android devices should be visually checked during `/check verify`.

## Follow-up

- [ ] Rebuild the Expo custom development client (`eas build --profile development` or local Android build) after installing `react-native-svg` so native SVG views render on device.
- [ ] Optional Agent Skills and MCP servers (deferred per engineer choice): consider searching and installing skills or MCP docs for `lucide-react-native`, `react-native-svg`, and `@expo-google-fonts/*` later, or connecting `Expo MCP Server` / `Context7 MCP` (noted in `AGENTS.md`) for live Expo SDK 58 and NativeWind v4 reference lookup.
- [ ] Note in `AGENTS.md`: `0001-stack-architecture` refers to `apps/mobile`, while the actual mobile source lives in root `src/`; keep path references aligned in `AGENTS.md` if `/sync` runs.
