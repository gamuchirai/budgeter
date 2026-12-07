# Verify: monthly budgets & alerts · spec 0007 · updated 2026-12-07
_Steps derived from spec 0007 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Open the `Budgets` tab with zero budgets → expect top summary card (`$0.00 of $0.00 allocated`), zero budget empty state, and `Copy from last month` primary CTA when previous month budgets exist → AC-3, AC-9
- [ ] Tap the period selector pill and switch between `offset = 0` and past periods (`-1..-12`) with `budgetResetDay` values `1` and `31` → expect month end clamping (`Jan 31 to Feb 27/28`), `"N days left"` / `"1 day left"` on current cycle, `"Period ended"` on past cycles, and alert banner hidden on past periods → AC-2, AC-3, AC-5
- [ ] Create budgets for `Groceries` (`95%`), `Dining` (`115%`), `Utilities` (`100%`), and `Transport` (`29%`) plus an unbudgeted `Kids` expense and a loan payment → expect cards sorted `115%`, `100%`, `95%`, `29%`, exact integer `% used`, `Over budget` / `At limit` / `Near limit` badges, `Unbudgeted spending` section with `Set budget`, and `Budgets` allocated spend excluding unbudgeted and loan payments while `Home` includes them → AC-3, AC-4, AC-6
- [ ] On `selectedOffset === 0` with `alert80PctEnabled = true` and a category at `85%`, tap `Dismiss` on the warning banner, restart or switch tabs, then add an expense pushing a category to `100%` → expect warning banner stays hidden across restarts and reappears in `over` styling on threshold escalation → AC-5
- [ ] Tap a budgeted category card → expect `BudgetDetailSheet` with up to `100` period expenses (`Former member` / `?` fallback when member deleted), `Edit Limit`, and inline `Delete` → `Confirm Delete` / `Cancel` → AC-7
- [ ] Tap `+ New Budget`, type `250.00`, tap `+ New category`, create `Pet Care` with emoji and `categoryAccents` color, then save → expect `CategoryFormModal` closes, `BudgetFormSheet` reopens with `Pet Care` selected and `250.00` intact, and duplicate case insensitive names show an inline error → AC-7, AC-8
- [ ] Switch household currency to `JPY` and edit a budget limit → expect `number-pad` keyboard, plain integer prefill, decimal input rejected, and `$0` / `¥0` formatting → AC-4, AC-7
- [ ] Inspect `Budgets` on a `320pt` viewport → expect zero horizontal overflow, `>= 44pt` touch targets on every interactive control, and `tabular` digits on all amounts and percentages → AC-4, AC-10

## Commands
- [ ] `npm run typecheck; if ($?) { npm run lint }` → zero TypeScript or ESLint errors across mobile → AC-10
- [ ] `npm --prefix functions run typecheck; if ($?) { npm --prefix functions run lint }` → zero TypeScript or ESLint errors across Cloud Functions → AC-10
- [ ] `npx jest __tests__/lib/currency.test.ts __tests__/features/budgets/budgets.test.ts __tests__/app/budgets.test.tsx __tests__/db/` → all unit, SQLite migration, and RNTL UI tests pass → AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10
- [ ] Run `npm --prefix functions exec jest` with `FIRESTORE_EMULATOR_HOST` active → `budgets` soft delete restoration and `createdAtMs <= resource.data.createdAtMs` rules pass while tombstone updates fail → AC-1, AC-10

## Acceptance-criteria coverage
- AC-1 covered by `0002_striped_namor.sql`, `truncateAllTables()`, `upsertBudget()`, `mergeCollectionDocs()`, `firestore.rules`, and rules emulator test · AC-2 covered by `BudgetsScreen`, `useBudgetsDashboard`, `PeriodPickerSheet`, and `period.ts` tests · AC-3 covered by `BudgetSummaryCard` and Home vs Budgets outflow test · AC-4 covered by `BudgetCategoryCard` and integer percentage/sorting tests · AC-5 covered by `BudgetAlertBanner` and monotonic dismissal/escalation tests · AC-6 covered by `UnbudgetedSpendingSection` · AC-7 covered by `BudgetDetailSheet` and `BudgetFormSheet` · AC-8 covered by `CategoryFormModal` and `createCategory()` · AC-9 covered by `copyBudgetsFromPreviousMonth()` and empty/header CTAs · AC-10 covered by token/badge updates, `44pt`/`320pt` UI checks, and full Jest + emulator suites.
