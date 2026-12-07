# Verify: navigation shell & home dashboard · spec 0005 · updated 2026-12-06
_Steps derived from spec 0005 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Sign in and complete onboarding → expect redirect to `/` showing the `Home` tab inside the four tab `HearthTabBar` (`Home`, `Budgets`, `Loans`, `Activity`) with the elevated centered `+` button above `GlassBar` → AC-1
- [ ] Tap each of the four tabs (`Budgets`, `Loans`, `Activity`, `Home`) and tap `+` from any tab → expect clean Slice 1 placeholder screens on unbuilt tabs and `QuickAddStubModal` opening above the tabs without navigating away → AC-1, AC-7
- [ ] On `Home` with active budgets, income, expenses, and a loan payment, inspect the Hero `Safe to Spend` card and `Income` / `Expenses` pills → expect total outflow (`expense + loan_payment`) subtracted from total budgeted limits, tabular figures, and zero `+` or `-` signs when a summary pill is zero → AC-2, AC-3
- [ ] On `Home` with no budgets set for the period, inspect the Hero card → expect fallback to `periodIncomeCents` (`spent of target income`), or `Add a budget or log income to track safe to spend` when both budgets and income are zero, and `over` label with `100%` clamped progress bar when overspent → AC-2, AC-3
- [ ] Tap the top left month pill (`Month YYYY`) → expect `PeriodPickerSheet` with 13 selectable periods, clamped month end boundaries for reset days 29 to 31, inclusive cycle captions when `budgetResetDay > 1`, and Hero, pills, and `Recent` updating together on selection → AC-4
- [ ] On the current period with an active unpaid loan due today, within 7 days, or overdue in `[startMs, endMs)`, inspect `LoanReminderBanner` → expect earliest eligible loan rendered; tap `Dismiss` to hide it across the household for that `monthKey`, or tap `Pay` to open `QuickAddStubModal` in loan payment mode → AC-5
- [ ] Inspect `Recent` on `Home`, tap a row (including one whose category or member was soft deleted) → expect up to 5 rows with local calendar labels (`Today`, `Yesterday`, `MMM D`, `MMM D, YYYY`), `'Uncategorized'` / `'Former member'` fallbacks, `TransactionPreviewSheet` on tap, and empty period copy when none exist → AC-6
- [ ] Tap the top right `AvatarStack` → expect `FamilyHubModal` showing household name, invite code, base currency, reset day, active members, live `useSyncStore` status, `Sign Out`, and `__DEV__` `UI Showcase` link → AC-7
- [ ] Pull down on `Home` and test corrupt `budgetResetDay` or SQLite failure → expect dynamic `toLocalCalendarDate(new Date())` recomputation, non blocking `syncEngine.pullAndFlush(...)` when signed in, loading skeleton on boot, explicit `VALIDATION_ERROR` card for corrupt reset day, and inline `Retry` card on SQLite failure → AC-8

## Commands
- [ ] `npm run typecheck` → passes with zero TypeScript errors → AC-1 to AC-8
- [ ] `npm run lint` → passes with zero ESLint errors → AC-1 to AC-8
- [ ] `npx jest` → all 21 test suites (91 tests) pass, covering clamped periods, currency formatting, Home snapshot queries, `HearthTabBar`, `HomeDashboardScreen`, and `useAppStore` → AC-1 to AC-8
- [ ] `npm --prefix functions run typecheck; if ($LASTEXITCODE -eq 0) { npm --prefix functions run build }` → passes with zero errors for `budgetResetDay` `1..31` Cloud Functions schemas → AC-4

## Acceptance-criteria coverage
- AC-1 covered by tab shell, `HearthTabBar`, `QuickAddStubModal`, and `_layout.tsx` guard checks · AC-2 covered by `getHomeDashboardSnapshot()` budget, income fallback, and total outflow checks · AC-3 covered by Hero over/left formatting, `JPY` 0 decimals, and zero pill checks · AC-4 covered by `PeriodPickerSheet` 13 periods and clamped `1..31` boundary checks · AC-5 covered by `LoanReminderBanner` eligibility, due date clamping, `Dismiss`, and `Pay` checks · AC-6 covered by `Recent` 5 row limit, soft delete `LEFT JOIN` fallbacks, and `TransactionPreviewSheet` checks · AC-7 covered by `AvatarStack`, `FamilyHubModal`, and placeholder tab checks · AC-8 covered by `useHomeDashboard` reactive refresh, `onDataChanged`, `wipeLocalData()`, loading skeleton, `VALIDATION_ERROR`, and `Retry` checks
