# 0016. Envelopes first UI and logic (retire monthly budget caps)

**Date**: 2026-12-18
**Status**: Proposed

## Summary

Hearth still carries legacy `Monthly Budgets` wording and `budgets.limitCents` cap logic in the `Budgets` tab, `Home` hero fallback, `FamilyHub` settings, and `80%` alert banners. This enhancement retires the `budgets` concept in both wording and logic so the envelope is the budget everywhere: the tab and screen become **Envelopes**, alert banners and `Home` compute directly from envelope funds and balances, and `FamilyHub` uses **Envelope reset day** and **80% envelope alerts**.

## Context

After shipping Spec `0015` (envelope budgeting and salary splitting), `src/app/(tabs)/budgets.tsx` still calls `getBudgetsScreenSnapshot` (reading `budgets.limitCents`) and renders `BudgetSummaryCard`, `No budgets`, and `Unbudgeted spending` above the envelope summary. Meanwhile, `BudgetAlertBanner` and `Home` (`SafeToSpendCard`) still fall back to `budgets.limitCents` when `envelopeModeEnabledAtMs` is unset, and `FamilyHub` labels settings as `Budget reset day` and `80% budget alerts`.

Because the envelope balance is now the real spending budget for every category, keeping `budgets.limitCents` logic and `Budgets` wording creates two competing models. Moving both the UI copy and the underlying summary/alert logic onto `getEnvelopeSnapshot` unifies the entire app around envelopes while keeping the `budgets` SQLite table in place strictly for backward compatibility with older OTA binaries.

## Requirements

**User stories**:
- As a household member, I want the `Budgets` tab, `Home`, and `FamilyHub` to speak consistently in terms of **Envelopes** (`Left in Envelopes`, `Ready to Assign`, `Envelope reset day`, `80% envelope alerts`).
- As a household member, I want the **Envelopes** screen to compute all balances, progress bars, and `80%` / `Needs Cover` alerts directly from envelope funds (`carriedOverCents + fundedCents + transfersNetCents`) rather than `budgets.limitCents`.
- As a household member, I want `+ New Envelope` in the header and tapping any envelope to open `EnvelopeDetailSheet` with `Available`, `Carried over`, `Funded`, `Transfers`, and `Expenses this period`, with no legacy `Edit Limit` or `Delete budget` controls.

**Acceptance criteria**:
- **AC-1**: Navigation and `Envelopes` screen wording: `HearthTabBar` / `(tabs)/_layout.tsx` renames the `Budgets` tab to `Envelopes`; `src/app/(tabs)/budgets.tsx` renames the screen title, loading, error, and empty states to `Envelopes`; `FamilyHub` renames `Budget reset day` to `Envelope reset day` and `80% budget alerts` to `80% envelope alerts`.
- **AC-2**: Unified `EnvelopeSummaryCard` and `+ New Envelope`: `BudgetsScreen` removes `BudgetSummaryCard`, `No budgets`, `Copy from last month`, `UnbudgetedSpendingSection`, and `BudgetFormSheet`, replacing them with a single `EnvelopeSummaryCard` (`Left in Envelopes`, `Ready to Assign`, period spent, cycle days remaining, progress bar, and conditional **Split Salary**, **Transfer**, and **Split Rules** actions) and a `+ New Envelope` header CTA that opens `CategoryFormModal`.
- **AC-3**: Envelope first category cards and alert logic: `BudgetsScreen` renders an `EnvelopeCategoryCard` for every active `expense` category in `envelopeSnapshot.envelopes`, where `availableCents` guides how much is left to spend (`$X.XX left` or `$X.XX over` + `Needs Cover` badge and one tap `Cover` button when `availableCents < 0`), and the progress bar uses `spentCents / Math.max(1, availableCents + spentCents)` (total envelope funds). `EnvelopeAlertBanner` computes `over` (`availableCents < 0`) and `warning` (`spentCents >= 80%` of total envelope funds when `availableCents >= 0` and total funds > 0) directly from `envelopeSnapshot.envelopes` instead of `budgets.limitCents`, respecting `budgetAlertDismissals` per period.
- **AC-4**: `EnvelopeDetailSheet` and loan routing: tapping any envelope card opens `BudgetDetailSheet` in envelope mode (`Envelope details`, `Available`, `Carried over`, `Funded`, `Transfers` with **Transfer** CTA and inline soft delete, and up to 100 `Expenses this period` including `loan_payment` transactions for `isLoanEnvelope`), with `Edit Limit` and `Delete budget` removed.
- **AC-5**: `Home` envelope first hero logic: `getHomeDashboardSnapshot` and `SafeToSpendCard` always use `Left in Envelopes` and `Ready to Assign` from `getEnvelopeSnapshot` (removing the `budgets.limitCents` `heroBasis: 'budget'` branch) so `Home` and `Envelopes` always reconcile.

## Options considered

### Option 1: Unified Envelope UI + Envelope Logic (fix in place)

Switch `BudgetsScreen`, `useBudgetsDashboard`, `BudgetAlertBanner`, `Home` (`getHomeDashboardSnapshot` + `SafeToSpendCard`), and `FamilyHub` labels to `getEnvelopeSnapshot` and envelope terminology. Keep the `budgets` SQLite table and `src/features/budgets/repository.ts` untouched in the schema for OTA safety.

**Pros**:
- Eliminates all duplicate `Budgets` vs `Envelopes` visuals and conflicting `budgets.limitCents` math in one clean pass.
- Zero SQLite migration or Firestore Rules changes required.

**Cons**:
- Existing tests asserting legacy `Monthly Budgets`, `BudgetSummaryCard`, `Safe to Spend` budget basis, or `Edit Limit` / `Delete budget` UI will be updated to match the envelope model.

### Option 2: Wording only rename while keeping `budgets.limitCents` logic

Rename labels from `Budgets` to `Envelopes` while still reading `budgets.limitCents` for alerts, `Home`, and progress bars.

**Pros**:
- Fewer logic changes.

**Cons**:
- Leaves `budgets.limitCents` out of sync with actual envelope balances, causing confusing `$0.00 allocated` cards and stale alerts.

## Decision

**Chosen option**: Option 1: Unified Envelope UI + Envelope Logic (fix in place)

We will switch the `Budgets` tab, `Home` hero summary, `80%` / `Needs Cover` alert calculation, and `FamilyHub` settings copy to the envelope model backed by `getEnvelopeSnapshot`, retiring legacy `budgets.limitCents` UI and cap logic from the screens.

**Implementation skills**: `expo-router` (`expo/skills`, `.agents/skills/expo-router/`) · `expo-design-system` (`expo/skills`, `.agents/skills/expo-design-system/`) · `styling-nativewind-v4-expo` (`tristanmanchester/agent-skills`, `.agents/skills/styling-nativewind-v4-expo/`)

## Feature design

**Component & logic inventory**:
- `HearthTabBar` / `(tabs)/_layout.tsx`: tab title `Budgets` → `Envelopes`.
- `EnvelopeSummaryCard` (`src/features/envelopes/components/EnvelopeSummaryCard.tsx`, new): unified summary card replacing `BudgetSummaryCard` + inline envelope card on `BudgetsScreen`.
- `EnvelopeCategoryCard` (`src/features/envelopes/components/EnvelopeCategoryCard.tsx`, new): renders each active expense envelope with `Available`, `Spent`, `Carried over`, split `%`, `Needs Cover` + `Cover` button, and envelope funded progress bar.
- `useBudgetsDashboard` (`src/features/budgets/use-budgets-dashboard.ts`, updated): driven by `getEnvelopeSnapshot`; computes `alertBanner` (`over` / `warning`) from `envelopeSnapshot.envelopes`; opens detail sheet by `categoryId` without requiring a `BudgetRow`.
- `getCategoryPeriodTransactions` (`src/features/budgets/queries.ts`, updated): includes `loan_payment` transactions routed to `categoryId` when `isLoanEnvelope` is active.
- `BudgetDetailSheet` (`src/features/budgets/components/BudgetDetailSheet.tsx`, updated): envelope first detail sheet without `Edit Limit` / `Delete budget`.
- `Home` (`src/features/home/queries.ts`, `SafeToSpendCard.tsx`, updated): always displays `Left in Envelopes` + `Ready to Assign` from `getEnvelopeSnapshot`.
- `FamilyHub` (`src/app/family-hub.tsx` or `src/features/family-hub/`, updated): `Envelope reset day` and `80% envelope alerts` copy.

**Value sourcing**:
| Surface | Value displayed / computed | Source |
|---|---|---|
| `EnvelopeSummaryCard` | `Left in Envelopes`, `Ready to Assign`, `periodSpentCents` | `getEnvelopeSnapshot` |
| `EnvelopeCategoryCard` | `availableCents`, `spentCents`, `carriedOverCents`, `splitBasisPoints`, `needsCover` | `EnvelopeCategoryComputation` from `getEnvelopeSnapshot` |
| `useBudgetsDashboard` | `alertBanner` (`over` when `availableCents < 0`, `warning` when `spentCents >= 0.8 * totalFunded`) | Derived from `envelopeSnapshot.envelopes` + `budgetAlertDismissals` |
| `SafeToSpendCard` | `Left in Envelopes`, `Ready to Assign` | `getEnvelopeSnapshot` via `getHomeDashboardSnapshot` |

**Critical test scenarios**:
- `Envelopes` screen consolidation: Verify `Envelopes` title, `+ New Envelope` CTA, `EnvelopeSummaryCard`, and `EnvelopeCategoryCard` list render with zero `Monthly Budgets` / `No budgets` / `Unbudgeted spending` text (`AC-1`, `AC-2`, `AC-3`).
- Envelope alert logic: Spend `85%` of a funded envelope and verify `warning` alert banner triggers without any `budgets` row; overspend via sync (`availableCents < 0`) and verify `over` banner + `Needs Cover` badge (`AC-3`).
- Envelope detail sheet: Tap an envelope card, verify transfers + expenses render (including `loan_payment` on loan envelope) and `Edit Limit` / `Delete budget` are absent (`AC-4`).
- `Home` reconciliation: Verify `SafeToSpendCard` always displays `Left in Envelopes` and `Ready to Assign` (`AC-5`).

## Build plan

1. Build `EnvelopeSummaryCard` and `EnvelopeCategoryCard` in `src/features/envelopes/components/` using `design.md` tokens, `44pt` touch targets, and `tabular` figures, satisfies **AC-2**, **AC-3**.
2. Update `useBudgetsDashboard` (`src/features/budgets/use-budgets-dashboard.ts`) and `getCategoryPeriodTransactions` (`src/features/budgets/queries.ts`) to drive the screen and `80%` / `Needs Cover` alerts from `getEnvelopeSnapshot` and support `openDetail(categoryId)` with `loan_payment` inclusion, satisfies **AC-3**, **AC-4**.
3. Update `BudgetDetailSheet`, `BudgetsScreen` (`src/app/(tabs)/budgets.tsx`), `(tabs)/_layout.tsx`, `Home` (`getHomeDashboardSnapshot` + `SafeToSpendCard`), and `FamilyHub` wording to `Envelopes` / `Envelope reset day` / `80% envelope alerts`, satisfies **AC-1** to **AC-5**.
4. Update `__tests__/app/budgets.test.tsx`, `__tests__/features/home/home-components.test.tsx`, and `__tests__/features/envelopes/envelope-components.test.tsx` to cover the unified envelope UI and alert logic, satisfies **AC-1** to **AC-5**.

## Consequences

**Positive**:
- Single mental model across `Home`, `Envelopes`, `QuickAdd`, and `FamilyHub`: the envelope is the budget in both wording and math.
- Zero SQLite schema or Firestore Rules changes required.

**Negative / tradeoffs**:
- Legacy `budgets` cap UI (`Edit Limit` / `Delete budget`) is retired from the app (the `budgets` table remains in SQLite for OTA compatibility).

## Migration plan

**Strategy**: no migration needed (UI + query logic consolidation on top of Spec `0015`).
**Phases**:
1. Ship updated `Envelopes` tab, `Home` hero, `FamilyHub` labels, and envelope alert logic via standard build or `eas update`.
**Rollback**: Revert UI/query changes in `src/app/(tabs)/budgets.tsx`, `src/features/budgets/`, `src/features/home/`, and `FamilyHub`.
**Risks**: Minimal; all Spec `0015` data and sync contracts remain unchanged.
