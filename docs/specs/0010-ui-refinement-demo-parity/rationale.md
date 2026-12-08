# 0010. UI refinement and demo parity rationale

## Context

Hearth already has four tab screens (`Home`, `Budgets`, `Loans`, `Activity`), auth and onboarding routes, `FamilyHub`, and multiple modal and bottom sheet flows. All four tab screens still use fixed bottom padding, while the shared screen primitive does not provide tab bar clearance. The glass bar uses a 14pt minimum bottom inset, and sheet inset behavior differs by component. The shared title and screen gutter tokens already match the prototype at 22pt and 16pt, but a shared 44pt minimum header height is not established. These differences can leave content or actions obscured on devices with different safe areas, keyboards, or screen sizes.

In `HearthTabBar.tsx`, the outer wrapper sets `height: barHeight + 24`, which leaves the `60pt` `+` button protruding `24pt` rather than half its height (`30pt`), while `GlassBar.tsx` sets `elevation: 8` on Android without an explicit elevation hierarchy for the sibling button. Bottom sheets also need consistent `topInset` guards and dynamic bottom inset padding so open keyboards and home indicators never obscure primary actions.

## Options considered

### Option 1: Fix in place through shared primitives and token alignment

Update `src/theme/tokens.json`, `design.md`, `GlassBar`, `HearthTabBar`, and `Screen`, export a shared `useTabBarClearance` hook, and apply those primitives across all built screens and sheets.

**Pros**:
- Keeps existing component APIs and test IDs intact while fixing every screen from one source of truth.
- Low migration risk with no parallel navigation shell to maintain.

**Cons**:
- Requires touching each built screen and sheet to remove fixed `120pt` padding and align header variants.

### Option 2: Strangler wrapper shell around existing routes

Introduce a second layout wrapper (`ScreenV2` and `TabBarV2`) and migrate screens one by one while keeping old wrappers alive.

**Pros**:
- Isolates changes per screen if regressions appear mid rollout.

**Cons**:
- Doubles navigation and layout maintenance in a small codebase where all screens are already under active development.

## Rationale

Hearth already centralizes colors, spacing, radii, and shadows in `src/theme/tokens.json` and wraps most tab content in `Screen`. Applying one clearance value to each actual scroll container handles both the `Screen` scroll views and the caller owned `Activity` list without adding another layout wrapper. The title and screen gutter tokens already match the prototype; the build raises the glass bar floor, corrects the FAB protrusion, and makes the missing header minimum explicit. Because the app is pre launch on a single codebase, in place updates are straightforward to verify with Jest, React Native Testing Library, and simulator checks.
