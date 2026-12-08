# 0010. UI refinement and demo parity

**Date**: 2026-12-08
**Status**: In Progress

## Summary

This enhancement aligns Hearth's built screens and overlays with `Hearth - Family Finance Prototype.html` while keeping content clear of device system bars and tab navigation. It replaces fixed scroll padding with clearance based on live safe area insets, refines the raised `+` button geometry, and makes inset handling consistent. Existing tokens already set the 22pt title and 16pt screen gutter, so the build preserves those values and fills the remaining layout gaps.

## Requirements

**User stories**:
- As a family member on any iOS or Android phone, I want every screen header, list, and bottom sheet to clear the status bar, notch, home indicator, and floating tab bar so nothing is clipped or hard to tap.
- As a user moving between `Home`, `Budgets`, `Loans`, `Activity`, and `QuickAddSheet`, I want spacing, typography, and the centered `+` action button to feel cohesive and match `Hearth - Family Finance Prototype.html`.

**Acceptance criteria**:
- **AC-1**: All built tab screens (`Home`, `Budgets`, `Loans`, `Activity`) use dynamic bottom clearance computed from live safe area insets and `HearthTabBar` height instead of fixed `120pt` padding, so the last list item or card clears the floating bar and `+` button on all screen sizes.
- **AC-2**: `HearthTabBar` renders the centered `+` button as a `60pt` circle protruding `30pt` above the glass bar, with a `4pt` `colors.bgCanvas` ring and indigo glow. Its wrapper allows the button and its touch area to extend beyond the bar, and its z index and Android elevation remain above `GlassBar` so shadows and touches are not clipped.
- **AC-3**: `GlassBar` renders native `BlurView` on iOS and a matching translucent surface on Android, enforcing a `16pt` minimum bottom padding floor when device gesture insets report `0`.
- **AC-4**: Screen headers and card gutters across all four tabs and `FamilyHub` match `Hearth - Family Finance Prototype.html`, using the existing 22pt title and 16pt screen gutter tokens, a 44pt minimum header height, and token based card spacing. Document the existing values and header height in `src/theme/tokens.json` and `design.md` as the shared source of truth.
- **AC-5**: Every built screen and overlay keeps its content and primary actions within the live top and bottom safe areas. This includes `QuickAddSheet`, `DatePickerSheet`, `TransactionDetailSheet`, `PeriodPickerSheet`, `MemberFilterSheet`, `BudgetDetailSheet`, `BudgetFormSheet`, `CategoryFormModal`, `LoanDetailSheet`, `LoanFormModal`, `FamilyHub`, sign in, onboarding, and join. Bottom sheets use the top inset where supported and dynamic bottom padding; full screen routes and native modal content use their safe area layout. Forms with text inputs keep primary actions reachable while the keyboard is open.
- **AC-6**: Interactive controls preserve at least `44pt` by `44pt` touch targets, large display text remains capped at `1.35x` font scaling, and all built screens render without horizontal overflow or overlapping header actions at the design system's supported narrow width of `320pt`.

## Decision

**Chosen option**: Option 1: Fix in place through shared primitives and token alignment.

We will update `src/theme/tokens.json`, `design.md`, `GlassBar`, `HearthTabBar`, and `Screen` in place, expose a shared `useTabBarClearance` helper, and roll out the standardized headers, dynamic clearance, and sheet safe areas across all built screens and modals.

**Implementation skills**: `expo-design-system` (`.agents/skills/expo-design-system/`) · `styling-nativewind-v4-expo` (`.agents/skills/styling-nativewind-v4-expo/`) · `expo-router` (`.agents/skills/expo-router/`)

## Rationale

Reasoning, rejected options, and full design context live in [rationale.md](rationale.md).

## Feature design

**Data model sketch**:
No database or sync schema changes. All changes are confined to UI tokens, shared layout helpers, and presentation components.

**API surface**:
- `useTabBarClearance(): number` (exported from `src/components/navigation/HearthTabBar.tsx`): returns `spacing.navBase + Math.max(insets.bottom, spacing.navMinBottom) + spacing.navFabProtrusion + spacing.md`. Each tab applies this value to the `contentContainerStyle` of its actual scroll container. For `Home`, `Budgets`, and `Loans`, that is the `Screen` scroll view; for `Activity`, it is the caller owned `FlatList`.
- `GlassBar` (`src/components/ui/GlassBar.tsx`): computes `bottomPadding = Math.max(insets.bottom, spacing.navMinBottom)` (setting `spacing.navMinBottom` to `16` in `tokens.json`).
- Shared sheet inset helper (in `src/components/ui/`): provides `topInset` from `useSafeAreaInsets().top` where the sheet API supports it, plus `bottomPadding = Math.max(insets.bottom, spacing.lg)` for sheet footers and native modal content.
- Screen header sizing: use the existing 22pt title and 16pt gutter tokens, and add `spacing.screenHeaderMinHeight: 44` for shared screen headers.
- Navigation spacing tokens: set `spacing.navMinBottom: 16` and add `spacing.navFabProtrusion: 30` to define the glass bar floor and FAB protrusion.

**Value sourcing**:
| Action | Value produced or displayed | Source |
|---|---|---|
| Tab scroll bottom padding | Dynamic clearance in `pt` | `useSafeAreaInsets().bottom` combined with `spacing.navBase`, `spacing.navMinBottom` (`16`), `spacing.navFabProtrusion` (`30`), and `spacing.md` |
| `GlassBar` bottom padding | Safe bottom floor in `pt` | `Math.max(useSafeAreaInsets().bottom, spacing.navMinBottom)` |
| Bottom sheet top guard | `topInset` in `pt` | `useSafeAreaInsets().top` |
| Screen header height and title size | `44pt` minimum height, existing `22pt` Manrope title | `src/theme/tokens.json` (`typography.title` and `spacing.screenHeaderMinHeight`) |

**Key invariants**:
- No tab screen may hardcode `paddingBottom: 120`; all scrollable tab bodies use `useTabBarClearance()`.
- `HearthTabBar` FAB wrapper always sits above `GlassBar` in both `zIndex` and Android `elevation` (`> 8`).
- Every built screen and overlay keeps visible content within the applicable live safe area; sheet APIs receive `topInset` when supported, and fixed action areas use `Math.max(insets.bottom, spacing.lg)`.
- Forms with text inputs keep their primary action reachable when the keyboard is visible; non form screens do not add keyboard handling without a user input need.

**Security model**:
Not applicable. No authentication, authorization, or household data access rules change.

**Critical test scenarios**:
- Dynamic clearance with zero and nonzero insets: the tab clearance hook returns `spacing.navBase + Math.max(insets.bottom, spacing.navMinBottom) + spacing.navFabProtrusion + spacing.md`, including the expected floor at `0` and larger clearance at `34`, verifies **AC-1**, **AC-3**.
- FAB geometry and Android layering: `HearthTabBar` renders `fab-quick-add` at `60x60`, centered with a 30pt protrusion, a 4pt `colors.bgCanvas` border, an unclipped touch area, and higher Android elevation and z index than `GlassBar`, verifies **AC-2**.
- Header and gutter parity: `Home`, `Budgets`, `Loans`, `Activity`, and `FamilyHub` use the existing 22pt title and 16pt screen gutter, a shared 44pt minimum header height, and token based card spacing, verifies **AC-4**.
- Safe area and keyboard behavior: exercise each built sheet, modal route, auth route, onboarding route, and join route at top and bottom inset extremes; keep form actions visible with the keyboard open, verifies **AC-5**.
- Accessibility and narrow viewport: interactive controls retain at least 44pt touch targets, large display text stays within the 1.35x cap, and representative built screens fit a 320pt viewport, verifies **AC-6**.

## Build plan

1. Update `src/theme/tokens.json` and `design.md` with `spacing.navMinBottom: 16`, `spacing.navFabProtrusion: 30`, and `spacing.screenHeaderMinHeight: 44`, preserving the existing 22pt title and 16pt screen gutter. Add the tab clearance hook and Android layering, satisfies **AC-2**, **AC-3**, **AC-4**.
2. Replace fixed `120pt` tab padding with the shared `useTabBarClearance()` hook in `Home`, `Budgets`, `Loans`, and `Activity`; align `FamilyHub` and the tab headers and cards to the existing tokens, satisfies **AC-1**, **AC-4**, **AC-6**.
3. Apply safe area handling to every built sheet, modal route, auth route, onboarding route, and join route. Use keyboard avoidance for forms with text inputs, not for read only surfaces, satisfies **AC-5**, **AC-6**.
4. Add and update Jest and RNTL tests for dynamic clearance, the glass bar floor, FAB geometry and layering, header sizing, and each overlay's safe area and keyboard behavior. Verify 320pt layout on iOS and Android, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**.

## Consequences

**Positive**:
- Every built screen and modal respects real device notches, home indicators, and Android gesture bars without magic padding numbers.
- Visual parity with `Hearth - Family Finance Prototype.html` is enforced from `tokens.json` and `design.md` rather than ad hoc per screen styles.

**Negative / tradeoffs**:
- Raising the glass bar floor from 14pt to 16pt and adding the 44pt header minimum slightly changes vertical rhythm and may require updating component style assertions.
- Android `GlassBar` uses a translucent surface rather than live backdrop blur to avoid frame drops on lower end devices, so iOS and Android bar translucency remain subtly different.

**Neutral**:
- Existing routes, navigation structure, and state stores remain unchanged.

## Follow-up

- [ ] Run `/check verify ui refinement & demo parity` on both iOS simulator and Android emulator, including a 320pt viewport, a zero bottom inset, and a device with a large gesture inset, after `/develop` finishes.
