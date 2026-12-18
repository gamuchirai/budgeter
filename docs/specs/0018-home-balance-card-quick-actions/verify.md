# Verify: Home balance card & quick actions · spec 0018 · updated 2026-12-18

_Steps derived from spec 0018 acceptance criteria and value sourcing. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Open Home with an active household and confirm `HomeHeader` (menu, bell, greeting) and Hearth colors match `design.md`, and neither `PeriodPickerSheet` nor `SummaryPills` appear on Home → AC-1, AC-2
- [ ] Confirm `NetBalanceCard` defaults to `All Time` and displays `Total Balance`, net balance (`income - outflow`, normalizing `-0` to `0`), `+Income`, and `-Expenses` formatted in `household.baseCurrency` → AC-3
- [ ] Tap the eye icon next to `Total Balance` → net balance, income, and expenses mask to `••••` (`Balance hidden`, button label `Show amounts`), and tapping again restores formatted figures → AC-3
- [ ] Tap the `All Time` pill → timeframe modal opens with `All Time`, `This Year`, and `This Month`; select `This Year` and `This Month` to verify instant balance updates → AC-3, AC-4
- [ ] Tap each tile in `HomeQuickActions`: `Expense` opens Quick Add in `expense` mode, `Income` opens Quick Add in `income` mode, `Scan Receipt` opens Quick Add and immediately launches `ReceiptScannerModal` (closing scanner stays in `expense` mode), and `Envelopes` navigates to `/(tabs)/budgets` → AC-5
- [ ] With an eligible loan due in the current local billing window (`offset = 0`), confirm `LoanReminderBanner` sits between `HomeQuickActions` and `RecentTransactionsCard`; tap `Dismiss` and confirm it clears using `currentPeriodMonthKey` → AC-6
- [ ] With transactions across multiple years, confirm `Recent` shows up to 5 latest entries across all history and `See all` navigates to `/activity`; with 0 transactions, confirm `"No transactions yet"` and `"Tap Expense or + below to log your first transaction"` → AC-7

## Commands
- [ ] `npm run typecheck` → exits 0 with no TypeScript errors → AC-1 to AC-7
- [ ] `npm run lint` → exits 0 with no lint errors → AC-1 to AC-7
- [ ] `npx jest __tests__/features/home/ __tests__/app/index.test.tsx __tests__/features/budgets/budgets.test.ts __tests__/features/envelopes/envelope-components.test.tsx` → all 5 suites pass → AC-1 to AC-7

## Acceptance-criteria coverage
- AC-1 covered by UI step 1 & Commands · AC-2 covered by UI step 1 & Commands · AC-3 covered by UI steps 2, 3, 4 & Commands · AC-4 covered by UI step 4 & Commands · AC-5 covered by UI step 5 & Commands · AC-6 covered by UI step 6 & Commands · AC-7 covered by UI step 7 & Commands
