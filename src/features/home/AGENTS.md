# Home Dashboard

Local SQLite queries, loan reminder dismissal actions, reactive refresh hook, and UI cards for the `Home` tab.

## Files

- `src/features/home/queries.ts`: `getHomeDashboardSnapshot()` computing Safe to Spend, income and expense totals, eligible loan reminder, and the 5 most recent transactions.
- `src/features/home/actions.ts`: `dismissLoanReminder()` persisting `reminderDismissedMonth` via `updateLoan()`.
- `src/features/home/use-home-dashboard.ts`: Hook reacting to `useAppStore.dataRevision`, focus, and pull to refresh.
- `src/features/home/components/`: `HomeHeader`, `SafeToSpendCard`, `SummaryPills`, `LoanReminderBanner`, `RecentTransactionsCard`, and `TransactionPreviewSheet`.

## Conventions

- Compute `totalOutflowCents` from active `expense + loan_payment` transactions (including unbudgeted expenses and soft deleted categories).
- Use `LEFT JOIN` with `deletedAtMs IS NULL` inside each `ON` clause so soft deleted categories, loans, or removed members render clean fallbacks (`Uncategorized`, `Loan`, `Former member`).
- Derive billing periods dynamically in the device time zone via `getBudgetPeriodWindow()` in `src/lib/period.ts`; surface an explicit `VALIDATION_ERROR` state if `budgetResetDay` is invalid.
- Governing spec: [0005](../../docs/specs/0005-navigation-shell-home-dashboard/index.md).

## Commands

```bash
npx jest __tests__/features/home/ __tests__/app/index.test.tsx
```

_Drafted by /sync from the introducing change, worth a quick human pass._
