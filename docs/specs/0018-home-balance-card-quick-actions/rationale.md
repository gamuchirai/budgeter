# 0018. Home balance card and quick actions layout: Rationale

## Context

Hearth currently displays a periwinkle hero card on Home tied to a selectable billing period (`PeriodPickerSheet`), showing `Left in Envelopes`, a progress bar, and `Ready to Assign`, followed by two separate `SummaryPills` cards (`Income` and `Expenses`) below it. Because households track ongoing balances across time, locking Home to one billing cycle hides the true running balance and pushes income and expenses into extra cards that take up vertical space above `Recent Transactions`.

Your reference layout places total balance, a privacy toggle, a compact timeframe control, and cash flow summary inside one hero card, followed immediately by four rounded square quick action tiles and the recent transactions list. Updating only the Home layout (while keeping `HomeHeader`, `design.md` colors, and all Envelopes and Activity period logic intact) makes Home faster to scan and act on without disturbing other tabs.

## Options considered

### Option 1: Refactor Home hero card and snapshot query in place
Update `getHomeDashboardSnapshot()` to query timeframe totals (`all_time`, `this_year`, `this_month`) and all history recent transactions, replace `SafeToSpendCard` plus `SummaryPills` with `NetBalanceCard` and `HomeQuickActions` on `src/app/(tabs)/index.tsx`, and keep `Envelopes` and `PeriodPickerSheet` untouched.

**Pros**:
- Cleanly removes unused billing period coupling from Home without breaking `Envelopes` or `PeriodPickerSheet`
- Keeps one SQLite snapshot call per Home render with simple, fast `SUM` queries
- Preserves existing `HomeHeader`, `LoanReminderBanner`, `RecentTransactionsCard`, and `HomeAlertsSheet`

**Cons**:
- Existing Home Jest and RNTL tests that assert `PeriodPickerSheet`, `Left in Envelopes`, or `SummaryPills` on Home must be updated to match the new contract

### Option 2: Add a Home only summary wrapper around the existing period snapshot
Keep `getHomeDashboardSnapshot()` unchanged for period math and run a second query hook on Home for all time totals, hiding `SummaryPills` and `PeriodPickerSheet` in JSX.

**Pros**:
- Leaves `getHomeDashboardSnapshot()` signatures untouched

**Cons**:
- Runs redundant period queries (`budgets`, `envelopes`, `13` period windows) on every Home focus even though Home no longer displays them
- Splits Home data loading across two hooks that can drift out of sync on `dataRevision`

## Rationale

Option 1 keeps Home's data flow simple and fast: one SQLite snapshot call computes all three timeframes in a single `SUM(CASE WHEN ...)` pass, resolves the current loan reminder and envelope alerts for `HomeAlertsSheet`, and fetches the five latest transactions across all history. Because `totalsByTimeframe` is returned together, switching between `All Time`, `This Year`, and `This Month` is instant UI state with zero extra SQLite queries. Keeping `PeriodPickerSheet` and `getBudgetPeriodWindow()` intact avoids regressions on `Envelopes`.
