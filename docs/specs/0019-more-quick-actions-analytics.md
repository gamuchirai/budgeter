# 0019. Home More quick actions sheet and Analytics screen

**Date**: 2026-12-18
**Status**: Proposed

## Summary

The quick actions row below the Home balance card keeps four full width tiles: `Expense`, `Income`, `Scan Receipt`, and `More`. Tapping `More` opens a bottom sheet listing every household shortcut (`Expense`, `Income`, `Scan Receipt`, `Envelopes`, `Analytics`, `Loan Payment`, and `Family Hub`). Tapping `Analytics` opens a dedicated `Analytics` screen matching your reference layout with four tabs (`Spending`, `Income`, `Envelopes`, `Loans`), a `react-native-svg` donut ring chart with category percentages, a budget or month over month insight banner, and a six month trend bar chart.

## Context

Spec `0018` placed `Expense`, `Income`, `Scan Receipt`, and `Envelopes` in the Home quick actions row, leaving no room for `Analytics`, `Loan Payment`, or `Family Hub` without crowding the row. Your reference layout solves this by keeping four evenly spaced tiles below the balance card and reserving the fourth slot for `More`, which reveals the full action menu on demand.

Your reference layout also pairs that `More` menu with a dedicated `Analytics` screen featuring a back/calendar top bar, segmented category tabs, a donut chart (`Your Spending` / `Total Spent`) with a two column percentage legend, a contextual insight banner, and a six month `Spending Trend` bar chart. Because Spec `0014` froze native dependencies for the current EAS binary (`package.json` already includes `react-native-svg` `15.16.0`), building the charts with `react-native-svg` and Hearth `design.md` tokens delivers the full visual layout with zero native rebuilds.

## Requirements

**User stories**:
- As a household member, I want four clean quick action tiles below the Home balance card with `More` as the fourth button so Home stays uncluttered while every shortcut remains one tap away.
- As a household member, I want an `Analytics` screen accessible from `More` that visualizes my spending, income, envelopes, and loans with a donut breakdown, insight banner, and six month trend chart.

**Acceptance criteria**:
- **AC-1**: `HomeQuickActions` renders exactly four equal width tiles (`Expense`, `Income`, `Scan Receipt`, `More`) spanning the full usable width below `NetBalanceCard` (superseding Spec `0018` AC-5's `Envelopes` tile). Tapping `More` opens `MoreQuickActionsSheet` (an RN `Modal` bottom sheet matching `PeriodPickerSheet`), which displays `Expense`, `Income`, `Scan Receipt`, `Envelopes` (`/(tabs)/budgets`), `Analytics` (`/analytics`), `Loan Payment` (`openQuickAddLoan()`), and `Family Hub` (`/family-hub`) with `44pt+` touch targets. Tapping any action closes `MoreQuickActionsSheet` first before presenting `QuickAddSheet` or navigating (avoiding stacked iOS modals).
- **AC-2**: `src/app/analytics.tsx` (a root `Stack` screen with bottom safe area padding and `loading`, `error`, `validation_error`, and empty household states) renders `AnalyticsScreen` with `ScreenHeader` (`left={{ icon: 'chevronLeft', onPress: () => (router.canGoBack() ? router.back() : router.replace('/(tabs)')), accessibilityLabel: 'Back' }}`, centered `"Analytics"` title, and right calendar icon button opening `PeriodPickerSheet` bound to Analytics' local `selectedPeriodOffset`, hidden on the `Loans` tab) and a four option `SegmentedControl` (`Spending`, `Income`, `Envelopes`, `Loans`, defaulting to `Spending`).
- **AC-3**: On the `Spending` tab, `AnalyticsDonutCard` displays `"Your Spending"`, a clickable period chip (`selectedPeriod.label` with `chevronDown` opening `PeriodPickerSheet`), a `react-native-svg` donut ring rendered via `<Circle>` (`strokeDasharray` + `strokeDashoffset`, handling 100% single slice cleanly) with centered `"Total Spent"` and `formatCurrencyCents(totalOutflowCents, baseCurrency)`, and a two column legend listing the top 5 categories plus `"Others"` (if more than 5) with largest remainder whole percentages (`"<1%"` for non zero slices rounding to `0%`). `loan_payment` rows with `categoryId: null` group under `"Loan Payments"`, and soft deleted categories retain their historical `categories.name` (or `"Uncategorized"` when `categoryId: null`). Zero spending renders an empty ring state.
- **AC-4**: Below the donut card on `Spending`, `AnalyticsInsightBanner` displays:
  - When funded Envelopes exist (`totalEnvelopePoolCents > 0`, computed as `sum(max(0, carriedOverCents + fundedCents + netTransfersCents))` excluding `unassignedSpentCents`, and `envelopeModeEnabledAtMs <= selectedPeriod.startMs`): `"You're on budget!"` at exact `0%`, `"You're X% under budget!"` (`"Great job managing your spending this month."`) when under, or `"You're X% over budget!"` (`"Review your envelopes to cover the gap."`) when over (`Math.round`).
  - Otherwise: compares `totalOutflowCents` against the previous period (`offset - 1`, loaded from 14+ period windows), showing `"No spending recorded yet this period"` when current is zero, `"No prior spending to compare"` when prior is zero, `"Spending matches last month"` on tie, or `"Spending is X% lower/higher than last month"`. Tapping the banner navigates to `/(tabs)/budgets`.
- **AC-5**: Below the insight banner on `Spending`, `AnalyticsTrendCard` displays `"Spending Trend"` with six chronological left to right vertical bars for `[offset - 5 .. offset]` (loaded from 18 period windows via `listSelectablePeriods` so 6 bars always render, with `offset < -12` bars non interactive; `selectedPeriod` highlighted in `colors.brand` with a floating pill callout showing `formatCurrencyCents(amountCents, baseCurrency)`, earlier months in `colors.brandTint`, `hitSlop` ensuring `44pt` touch targets on `320pt` screens). Tapping an active bar updates local `selectedPeriodOffset`.
- **AC-6**: Switching to `Income` renders the same donut card (`"Your Income"`, `"Total Earned"`, top 5 income categories + `"Others"`) and six month `"Income Trend"` bar chart (no insight banner). Switching to `Envelopes` renders `Left in Envelopes`, `Ready to Assign`, and read only `EnvelopeCategoryCard` rows (tapping navigates to `/(tabs)/budgets`). Switching to `Loans` renders all time / current cycle total remaining principal, overall payoff percentage via `computePayoffPercent`, and per loan progress rows (tapping navigates to `/(tabs)/loans`).
- **AC-7**: `getAnalyticsSnapshot({ currentDate, selectedOffset, householdId? }, dbInstance)` in `src/features/analytics/queries.ts` returns `Result<AnalyticsSnapshot | null, StorageError>`, validates `assertValidBudgetResetDay(household.budgetResetDay)`, computes all metrics from local SQLite (`transactions`, `categories`, `loans`, `envelope_transfers`, `envelope_split_rules`, `households`) scoped by `listSelectablePeriods`, and preserves `design.md` color tokens and `tabular` figures throughout.

## Options considered

### Option 1: Build Analytics queries and SVG charts in house on existing SQLite + `react-native-svg`
Create `MoreQuickActionsSheet.tsx` in `src/features/home/components/`, `src/features/analytics/` (`queries.ts`, `use-analytics-dashboard.ts`, `AnalyticsDonutChart.tsx`, `AnalyticsTrendChart.tsx`, `AnalyticsInsightBanner.tsx`), route `/analytics` via `src/app/analytics.tsx`, and render the donut ring with `react-native-svg` (`15.16.0`) `<Circle>` strokes and trend bars with `View` primitives.

**Pros**:
- Zero new native dependencies, preserving Spec `0014` EAS binary and OTA update compatibility
- Uses existing `design.md` tokens, `ScreenHeader`, `PeriodPickerSheet`, `getEnvelopeSnapshot`, and `getLoansDashboardSnapshot`
- Offline first and instant on local SQLite

**Cons**:
- Requires writing custom SVG arc/stroke math for the donut ring and bar height scaling (about 120 lines of pure geometry)

### Option 2: Add a third party React Native charting library (`victory-native` or `react-native-gifted-charts`)
Install a charting package to render the donut and bar charts.

**Pros**:
- Built in chart animations and tooltip helpers

**Cons**:
- Risks native module/skia dependencies incompatible with the frozen Spec `0014` EAS binary
- Harder to match Hearth `design.md` tokens, `tabular` Manrope typography, and compact legend layout

## Decision

**Chosen option**: Option 1: Build Analytics queries and SVG charts in house on existing SQLite + `react-native-svg`

Update `HomeQuickActions` to show `Expense`, `Income`, `Scan Receipt`, and `More` (opening `MoreQuickActionsSheet`), and build `/analytics` in `src/features/analytics/` using `react-native-svg` (`15.16.0`) and existing SQLite queries.

**Implementation skills**: `expo-design-system` (`expo/skills`, `.agents/skills/expo-design-system/`) · `expo-router` (`expo/skills`, `.agents/skills/expo-router/`)

## Rationale

Option 1 respects the Spec `0014` native dependency freeze by using `react-native-svg` already installed in `package.json`, keeping OTA updates safe. Computing all four tabs (`Spending`, `Income`, `Envelopes`, `Loans`) from existing local SQLite tables and `listSelectablePeriods` keeps Analytics instant offline and consistent with `Home`, `Envelopes`, and `Loans`.

## Feature design

**Data model sketch**:
No SQLite or Firestore schema changes. All figures derive from existing `transactions`, `categories`, `loans`, `envelope_transfers`, `envelope_split_rules`, and `households` tables.

**API surface**:
Local TypeScript interfaces in `src/features/analytics/queries.ts` and `src/features/analytics/use-analytics-dashboard.ts`:

| Symbol | Inputs | Outputs | Notes |
|---|---|---|---|
| `getAnalyticsSnapshot` | `{ currentDate, selectedOffset, householdId? }` | `Result<AnalyticsSnapshot \| null, StorageError>` | returns `periods`, `selectedPeriod`, `spending`, `income`, `insight`, `envelopes`, `loans` |
| `useAnalyticsDashboard` | `selectedOffset` (local state in `AnalyticsScreen`, default `0`) | `{ loadState, snapshot, error, refreshing, refresh, retry }` | refreshes on focus, `dataRevision`, and local `selectedOffset` |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| `Spending` & `Income` donut slices | category totals, percentages (top 5 + `Others`) | `transactions` (`deletedAtMs IS NULL`) left joined to `categories` (keeping historical names; `loan_payment` with `categoryId: null` grouped as `"Loan Payments"`) within `selectedPeriod` |
| `Total Spent` / `Total Earned` | formatted total in `baseCurrency` | sum of active period outflows / income via `formatCurrencyCents(cents, household.baseCurrency)` |
| `Spending` insight percentage | under/over budget % or month over month % | derived from `sum(max(0, carriedOverCents + fundedCents + netTransfersCents))` when > 0 and `envelopeModeEnabledAtMs <= selectedPeriod.startMs`, else `selectedOffset - 1` period outflow |
| 6 month trend bars | 6 `{ monthKey, shortLabel, totalCents, offset }` items | single range query over `listSelectablePeriods(currentDate, budgetResetDay, 18)` windows `[selectedOffset - 5 .. selectedOffset]` |
| `Envelopes` & `Loans` tabs | envelope balances and loan payoff progress | `getEnvelopeSnapshot` (for `selectedPeriod`) and `getLoansDashboardSnapshot` (all time / current cycle) with `computePayoffPercent` |

**Key invariants**:
- `HomeQuickActions` always renders four equal width tiles (`flex: 1`) with `More` as the fourth tile.
- Donut slice percentages for non zero categories use whole integers summing to `100%` (largest remainder rounding), displaying `"<1%"` for non zero slices rounding to `0%`, rendered with `<Circle>` `strokeDasharray` / `strokeDashoffset`.
- Analytics `selectedOffset` is local screen state (`[-12, 0]`); trend bars for `offset < -12` render non interactive context, and `Loans` hides the header calendar button.
- All amounts render with `tabular` (`tabular-nums`) and `formatCurrencyCents(cents, household.baseCurrency)`.

**Security model**:
All reads remain scoped to the single local `household.id` authenticated by Spec `0004` (`useAuthStore`). No new network endpoints or permissions are introduced.

**Critical test scenarios**:
- Quick actions & More sheet: `HomeQuickActions` renders `Expense`, `Income`, `Scan Receipt`, and `More`; tapping `More` opens `MoreQuickActionsSheet` and tapping `Analytics` navigates to `/analytics`, verifies **AC-1**.
- Analytics snapshot & insight math: `getAnalyticsSnapshot` computes Spending/Income donut slices (top 5 + `Others` summing to 100%), Envelope funded vs month over month insight copy, and 6 month trend bars, verifies **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**.
- Analytics UI & navigation: `AnalyticsScreen` renders `ScreenHeader` with back and calendar buttons, switches between `Spending`, `Income`, `Envelopes`, and `Loans` tabs, and updates `selectedPeriodOffset` when a trend bar or `PeriodPickerSheet` option is tapped, verifies **AC-2**, **AC-5**, **AC-6**.

## Build plan

1. Add `moreHorizontal`, `barChart`, and `trendingUp` icons to `src/components/ui/Icon.tsx`, update `HomeQuickActions` to render `Expense`, `Income`, `Scan Receipt`, and `More`, build `MoreQuickActionsSheet` in `src/features/home/components/`, and wire `More` and `/analytics` navigation in `src/app/(tabs)/index.tsx`, satisfies **AC-1**.
2. Build `src/features/analytics/queries.ts` (`getAnalyticsSnapshot`) and `src/features/analytics/use-analytics-dashboard.ts` computing Spending/Income category breakdowns, insight banner metrics, 6 month trend bars, Envelopes summary, and Loans summary, satisfies **AC-4**, **AC-6**, **AC-7**.
3. Build `AnalyticsDonutChart` (`react-native-svg` `<Circle>`), `AnalyticsTrendChart`, `AnalyticsInsightBanner`, and `src/app/analytics.tsx` with `ScreenHeader` (`left` back button), `PeriodPickerSheet` (local `selectedOffset`), and the 4 segmented tabs (`Spending`, `Income`, `Envelopes`, `Loans`), satisfies **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**.
4. Add Jest and RNTL tests in `__tests__/features/analytics/queries.test.ts`, `__tests__/app/analytics.test.tsx`, and update `__tests__/features/home/home-components.test.tsx` and `__tests__/app/index.test.tsx`, satisfies **AC-1** to **AC-7**.

## Consequences

**Positive**:
- Home quick actions stay clean at four full width tiles while exposing `Analytics`, `Envelopes`, `Loan Payment`, and `Family Hub` in `More`
- `Analytics` delivers the visual donut, insight banner, and 6 month trend chart from your screenshot using existing `react-native-svg`

**Negative / tradeoffs**:
- Opening `Envelopes` from Home now takes two taps (`More` -> `Envelopes`) instead of one (though `Envelopes` remains directly in the bottom tab bar)
- Custom SVG donut geometry must be maintained in house instead of delegating to a chart library

**Neutral**:
- No SQLite migrations or native dependency changes required

## Follow-up

- [ ] Enroll a new row in `docs/scope/scope.md` (Slice 9) pointing to `docs/specs/0019-more-quick-actions-analytics.md`
