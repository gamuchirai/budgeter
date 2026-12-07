# 0005. Navigation shell and home dashboard: rationale

## Context

Hearth needs its primary mobile navigation shell and `Home` dashboard so family members can land directly on live household numbers after signing in. The visual system in `design.md` and `Hearth - Family Finance Prototype.html` defines a four tab glass bottom bar (`Home`, `Budgets`, `Loans`, `Activity`) centered around an elevated `+` button, a `Safe to Spend` hero card, `Income` and `Expenses` summary pills, a dismissible upcoming loan reminder banner, and a five row recent activity card.

Meanwhile, the codebase already includes the `src/components/ui/` primitives (Spec `0002`), local SQLite tables and repositories (Spec `0003`), and `getBudgetPeriodWindow` in `src/lib/period.ts`. Spec `0004` (`Authentication and household onboarding`) is in progress and owns the sign in and onboarding guard; later slices (`Quick Add`, `Budgets`, `Loans`, `Receipt OCR`, `Family Hub`) will be built incrementally under the project's **Tracer Bullet** build approach and **Beta** quality workflow.

Without a clear spec for this slice, an engineer could either duplicate the prototype with hardcoded placeholder totals, choose an inconsistent formula between allocated budgets and period income for `Safe to Spend`, break Expo Router's `/` root route when moving away from `src/app/index.tsx`, or hide `Sign Out` and sync visibility once the temporary boot screen is replaced.

## Options considered

### Option 1: Expo Router `Tabs` with custom `GlassBar` tab bar and unified Home snapshot query

Define `src/app/(tabs)/_layout.tsx` using Expo Router `Tabs` with four real tab files (`index.tsx`, `budgets.tsx`, `loans.tsx`, `activity.tsx`) and a custom `HearthTabBar` component wrapped in `GlassBar` that renders a five column grid with the raised `+` button in the middle. Host `QuickAddStubModal` above the tabs via `useAppStore`, route `AvatarStack` taps to `src/app/family-hub.tsx`, and compute all `Home` data in a single `getHomeDashboardSnapshot()` SQLite query refreshed by `dataRevision`, screen focus, and pull to refresh.

**Pros**:
- Keeps clean Expo Router file based URLs (`/`, `/budgets`, `/loans`, `/activity`, `/family-hub`) that later slices upgrade in place without changing navigation structure.
- Separates the five column `+` FAB layout cleanly inside `HearthTabBar` without needing a fake fifth route file.
- Computes Hero budget first totals, loan due banner eligibility, and left joined recent rows in one predictable offline read.

**Cons**:
- Requires removing `src/app/index.tsx` so `(tabs)/index.tsx` owns `/` without route conflicts.
- Introduces a lightweight `dataRevision` counter in `useAppStore` that future write paths and `syncEngine` must bump.

### Option 2: Standard Expo Router `Tabs` with a dummy middle tab screen

Use Expo Router's default tab bar with five `<Tabs.Screen>` entries where the middle `add` tab intercepts `tabPress` via `e.preventDefault()` and overrides `tabBarButton` for the `+` button, while querying each Home card independently in separate `useEffect` hooks.

**Pros**:
- Avoids writing a full custom `HearthTabBar` wrapper around all five slots.
- Each Home section fetches its own data independently.

**Cons**:
- Leaves a dead `src/app/(tabs)/add.tsx` route file that can be reached via deep links or test navigation if not carefully blocked.
- Independent SQLite queries per card risk showing mismatched period data or staggered flicker during period switches and sync updates.

### Option 3: Single screen state switcher inside `src/app/index.tsx`

Keep `src/app/index.tsx` as the sole route and switch `Home`, `Budgets`, `Loans`, and `Activity` via local Zustand state, matching the single file prototype HTML structure.

**Pros**:
- Zero route refactoring required in `src/app/`.
- Fast to toggle tabs in memory without Expo Router screen transitions.

**Cons**:
- Breaks Expo Router deep linking, hardware back navigation, and `useFocusEffect` lifecycle across tabs, fighting the project's `expo-router` architecture.
- Forces a rewrite of navigation when Slices 2 through 6 add sub routes and modal sheets.

## Rationale

Option 1 fits Hearth's **Tracer Bullet** approach and existing `expo-router` plus `GlassBar` foundation cleanly. Using real `(tabs)` routes with a custom `HearthTabBar` delivers the exact five column glass bottom bar and raised `+` button from `design.md` without leaving a dummy route file behind. Hosting `QuickAddStubModal` in `(tabs)/_layout.tsx` and `Family Hub` as a modal stack route ensures `+` works from any tab and keeps `Sign Out` and sync status reachable before Slice 6 ships.

Computing `Safe to Spend` from `totalBudgetedCents` first with an automatic fallback to `periodIncomeCents` resolves the mismatch between the prototype (which assumes budgets exist) and a newly onboarded Slice 1 household (which starts with zero budgets). Counting `expense + loan_payment` in Hero spent keeps the Hero card consistent with the `Expenses` summary pill, and consolidating all `Home` reads into `getHomeDashboardSnapshot()` refreshed via `dataRevision` guarantees atomic period updates and zero flicker offline.

### Reset day policy

The existing household model, onboarding flow, sync validators, and period helper limit reset days to `1..28`. This prevents calendar overflow but does not let a household align its cycle with a month end date on days `29`, `30`, or `31`.

**Option 1: Support days `1..31` with per month end clamping**

Keep the configured day as the household setting. For each calendar month, use the smaller of the configured day and that month's final day. A day `31` therefore produces January 31 to February 28 or 29, then February 28 or 29 to March 31.

**Pros**:
- Households can choose a cycle boundary that matches a month end or a pay date late in the month.
- Half open periods remain consecutive, and the configured day resumes as soon as the calendar month supports it.

**Cons**:
- Onboarding, local repositories, Cloud Functions, sync schemas, Firestore rules, Home, and Budgets must accept the expanded range together.
- Older app versions reject synced household values above `28`, so the new values must not be enabled until supported clients understand them.

**Option 2: Keep reset days limited to `1..28`**

Retain the existing range in every form, validator, and period calculation.

**Pros**:
- Preserves the current contract and avoids short month boundary rules.
- Older clients remain compatible without a coordinated update.

**Cons**:
- Households cannot choose days `29`, `30`, or `31` as their reset day.

**Decision**: You chose Option 1. The lower risk recommendation was Option 2 because the existing code and specs already enforce it. Supporting the expanded range is still straightforward when every client, callable, sync schema, and Firestore rule changes together. There is no SQLite schema migration because `budgetResetDay` is already stored as an integer, and existing values from `1` through `28` remain valid.

The shared period helper uses the device's local calendar because the household model has no time zone field. This avoids a schema change, but family members in different time zones can briefly disagree near a period boundary. Period labels use the month containing the period start, and date captions use calendar arithmetic so daylight saving changes do not shift the displayed day. Home reports total household outflow, while Budgets reports expenses in budgeted categories only; separate labels keep these useful but different measures clear.
