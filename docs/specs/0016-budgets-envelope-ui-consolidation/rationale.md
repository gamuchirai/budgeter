# 0016. Rationale: Envelopes first UI and logic

## Context

After shipping Spec `0015` (envelope budgeting and salary splitting), `src/app/(tabs)/budgets.tsx` still called `getBudgetsScreenSnapshot` (reading `budgets.limitCents`) and rendered `BudgetSummaryCard`, `No budgets`, and `Unbudgeted spending` above the envelope summary. Meanwhile, `BudgetAlertBanner` and `Home` (`SafeToSpendCard`) still fell back to `budgets.limitCents` when `envelopeModeEnabledAtMs` was unset, and `FamilyHub` labeled settings as `Budget reset day` and `80% budget alerts`.

Because the envelope balance is now the real spending budget for every category, keeping `budgets.limitCents` logic and `Budgets` wording created two competing models. Moving both the UI copy and the underlying summary/alert logic onto `getEnvelopeSnapshot` unifies the entire app around envelopes while keeping the `budgets` SQLite table in place strictly for backward compatibility with older OTA binaries.

## Options considered

### Option 1: Unified Envelope UI + Envelope Logic (fix in place)

Switch `BudgetsScreen`, `useBudgetsDashboard`, `BudgetAlertBanner`, `Home` (`getHomeDashboardSnapshot` + `SafeToSpendCard`), and `FamilyHub` labels to `getEnvelopeSnapshot` and envelope terminology. Keep the `budgets` SQLite table and `src/features/budgets/repository.ts` untouched in the schema for OTA safety.

**Pros**:
- Eliminates all duplicate `Budgets` vs `Envelopes` visuals and conflicting `budgets.limitCents` math in one clean pass.
- Zero SQLite migration or Firestore Rules changes required.

**Cons**:
- Existing tests asserting legacy `Monthly Budgets`, `BudgetSummaryCard`, `Safe to Spend` budget basis, or `Edit Limit` / `Delete budget` UI needed updates to match the envelope model.

### Option 2: Wording only rename while keeping `budgets.limitCents` logic

Rename labels from `Budgets` to `Envelopes` while still reading `budgets.limitCents` for alerts, `Home`, and progress bars.

**Pros**:
- Fewer logic changes.

**Cons**:
- Leaves `budgets.limitCents` out of sync with actual envelope balances, causing confusing `$0.00 allocated` cards and stale alerts.
