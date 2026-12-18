# Verify: Envelopes first UI & logic · spec 0016 · updated 2026-12-18

_Steps derived from spec 0016 acceptance criteria and Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Open the app and inspect the bottom navigation bar → 2nd tab is labeled `Envelopes` → AC-1
- [ ] Open the `Envelopes` tab → header shows `Envelopes` + `+ New Envelope`, one `EnvelopeSummaryCard` (`Left in Envelopes`, `Ready to Assign`, period spent, cycle days remaining, progress bar, and conditional **Split Salary**, **Transfer**, **Split Rules**), and `EnvelopeCategoryCard` rows with zero `Monthly Budgets`, `No budgets`, `Copy from last month`, or `Unbudgeted spending` copy → AC-1, AC-2, AC-3
- [ ] Tap `+ New Envelope` → `CategoryFormModal` opens directly and creates a new expense envelope without opening a monthly limit form → AC-2
- [ ] Spend 85% of a funded envelope (with no `budgets` row) → `80%+ used` badge on the card and `Envelope warning` alert banner appear; dismiss persists per period via `budgetAlertDismissals` → AC-3
- [ ] Overspend an envelope (`availableCents < 0`) → `$X.XX over` readout, `Needs Cover` badge, `Cover` button (opening transfer sheet targeting that category), and `Envelope alert` banner appear → AC-3
- [ ] Tap an envelope card (including the active loan envelope with a `loan_payment`) → `BudgetDetailSheet` shows `Envelope details`, `Available`, `Carried over`, `Funded`, `Transfers` with **Transfer** CTA and inline soft delete, and `Expenses this period` including `loan_payment` rows, with no `Edit Limit` or `Delete budget` buttons → AC-4
- [ ] Open `Home` and compare `SafeToSpendCard` against `EnvelopeSummaryCard` → `Left in Envelopes` and `Ready to Assign` match identically across periods and currencies → AC-5
- [ ] Open `FamilyHub` and `HouseholdSettingsSheet` → settings show `Envelope reset day` and `80% envelope alerts` → AC-1

## Commands
- [ ] `npm run typecheck` → exits 0 with zero TypeScript errors → AC-1..AC-5
- [ ] `npm run lint` → exits 0 with zero lint errors or warnings → AC-1..AC-5
- [ ] `npx jest __tests__/app/budgets.test.tsx __tests__/features/home/home-components.test.tsx __tests__/features/envelopes/envelope-components.test.tsx __tests__/components/navigation/HearthTabBar.test.tsx __tests__/app/index.test.tsx __tests__/features/home/queries.test.ts __tests__/app/family-hub.test.tsx __tests__/features/family-hub/HouseholdSettingsSheet.test.tsx` → all 8 suites (37 tests) pass → AC-1..AC-5

## Acceptance-criteria coverage
- AC-1 covered by tab bar, `Envelopes` screen, and `FamilyHub` checks · AC-2 covered by `EnvelopeSummaryCard` and `+ New Envelope` checks · AC-3 covered by `EnvelopeCategoryCard`, `80%` warning, and `Needs Cover` checks · AC-4 covered by `BudgetDetailSheet` and `loan_payment` check · AC-5 covered by `Home` reconciliation check
