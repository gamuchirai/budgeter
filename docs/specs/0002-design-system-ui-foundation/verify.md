# Verify: design system & UI foundation · spec 0002 · updated 2026-12-06
_Steps derived from spec 0002 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Open `/` in dev mode (`__DEV__ = true`) and tap `UI Showcase` → `/design-system` renders all light mode and receipt paper color swatches, `Manrope` and `Inter` typography variants, tabular numeric columns, all 18 UI primitives, and `GlassBar`, with Slice 5 dark camera tokens excluded → AC-1, AC-3, AC-4, AC-6, AC-9
- [ ] Inspect `/design-system` on a narrow viewport (`<= 360pt` width) → long labels truncate with ellipses, `ChipGroup` scrolls horizontally, `SegmentedControl` fits on one line, and zero horizontal overflow occurs → AC-6
- [ ] Tap `Save Expense`, `Pay`, `Quick add`, `Family Hub` avatars, `ToggleSwitch`, and `SegmentedControl` on `/design-system` → every interactive control responds with at least a `44pt` by `44pt` touch area and `Toast` auto dismisses after `1800ms` (resetting on message update) → AC-5, AC-6
- [ ] Inspect `GlassBar` and `HeroGradientCard` on iOS and Android development builds → iOS `GlassBar` renders `BlurView` (`tint="light"`, `intensity={80}`) while Android renders `#FFFFFFE6` with `elevation: 8` (`70 + Math.max(insets.bottom, 14)` height, `1px` `#EAECF0` top border), and `HeroGradientCard` glow is unclipped → AC-7, AC-8
- [ ] Raise OS dynamic type scaling above `1.5x` → `amountInput`, `hero`, `stat`, and `title` cap at `1.35x` while `body` copy scales with OS settings → AC-4
- [ ] Simulate or build with `__DEV__ = false` → `/` hides `UI Showcase` and navigating to `/design-system` redirects to `/` → AC-9

## Commands
- [ ] `npm run typecheck` → exits 0 with strict TypeScript enabled → AC-2
- [ ] `npm run lint` → exits 0 with zero ESLint errors → AC-2
- [ ] `npx jest` → all 14 suites (62 tests) pass, covering token parity, `cn()`, `app.config.ts`, `useFonts` error and `2000ms` timeout fallback, `tabular-nums`, `>= 44pt` touch targets, `ProgressBar` thresholds, `GlassBar` platform branches, `Toast` timer reset, and `__DEV__` showcase gating → AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9

## Acceptance-criteria coverage
- AC-1 covered by `design.md` inspection and token tests · AC-2 covered by `__tests__/theme/tokens.test.ts` and `typecheck`/`lint` · AC-3 covered by `__tests__/app/_layout.test.tsx` and `AppText` tests · AC-4 covered by `AppText` `tabular-nums` and `maxFontSizeMultiplier` tests · AC-5 covered by `primitives.test.tsx` touch target and role/state tests · AC-6 covered by `primitives.test.tsx` and narrow viewport truncation checks · AC-7 covered by `GlassBar` iOS/Android platform tests · AC-8 covered by `HeroGradientCard` and `Button` `boxShadow` tests · AC-9 covered by `__tests__/app/design-system.test.tsx` and showcase inspection
