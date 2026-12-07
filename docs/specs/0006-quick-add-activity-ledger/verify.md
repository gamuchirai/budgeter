# Verify: quick add sheet & activity ledger · spec 0006 · updated 2026-12-07
_Steps derived from spec 0006 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Tap the centered `+` button on `HearthTabBar` from any tab → `QuickAddSheet` opens in create mode with `Expense` and `Income` segments only (no `Loan Payment` or `Scan receipt`), preselecting the most recent active category and active member → AC-1, AC-3
- [ ] Switch `household.baseCurrency` between `USD` (2 decimals, `+10/+25/+50/+100`) and `JPY` (0 decimals, `.` omitted, `+500/+1000/+5000/+10000`) → live keypad preserves trailing `.` and `.X`, formats with `tabular-nums`, and clamps additive chips at `999,999,999` with `"Maximum amount reached"` → AC-2, AC-8
- [ ] Focus `Merchant or source` (`BottomSheetTextInput`) → custom numeric keypad collapses while the OS keyboard is open and restores on blur or `keyboardDidHide` → AC-2
- [ ] Tap the date chip (`Today`) → `DatePickerSheet` opens on a `320pt` wide screen with `7` Sunday-start columns (`44pt` cells), future dates disabled; selecting `Yesterday` stamps local noon `12:00:00.000` → AC-3, AC-8
- [ ] Tap `Save Expense` with `$0` → `"Enter an amount first"` toast appears above the sheet without closing; tap `+25` then `Save Expense` → saves with category name as `title`, `note = null`, bumps `dataRevision`, closes sheet, and shows `"Saved to Activity"` above the portal → AC-4, AC-8
- [ ] Open `Activity`, search `"100%"` and `"groceries"`, switch single select filter chips (`All`, `Expenses`, `Income`, `Loans`, `Has Receipt`), and pick a member in `MemberFilterSheet` → matches across active joined columns, hides soft deleted join names from search while showing fallback labels (`Uncategorized`, `Loan`, `Former member`), paginates past `50` rows, and resets via `"Clear filters"` → AC-5, AC-6
- [ ] Tap a transaction row in `Home` `Recent` or `Activity` → `TransactionDetailSheet` opens showing amount, title, category or loan badge, local day label, attributed member, creator name if different, and receipt summary (or `"Receipt attached (details syncing)"` when `hasReceipt` is true without a local receipt row) → AC-7
- [ ] Tap `Edit` on an `expense` or `income` row (verify `Edit` is hidden on `loan_payment`), keep the past date unchanged, expand `Add note`, save, then open and tap `Delete` → `Confirm Delete` → past timestamp is preserved on edit, soft delete cascades and shows `"Transaction deleted"`, and stale open sheets auto close with `"This transaction was already deleted"` → AC-1, AC-4, AC-7, AC-8

## Commands
- [ ] `npm run typecheck` → exits 0 with zero TypeScript errors → AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8
- [ ] `npm run lint` → exits 0 with zero ESLint errors → AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8
- [ ] `npx jest` → all 27 test suites (112 tests) pass including `keypad.test.ts`, `date-labels.test.ts`, `queries.test.ts`, `quick-add-sheet.test.tsx`, `transaction-detail-sheet.test.tsx`, and `activity.test.tsx` → AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8

## Acceptance-criteria coverage
- AC-1 covered by step 1, step 8, and command checks · AC-2 covered by step 2, step 3, and `keypad.test.ts` · AC-3 covered by step 1, step 4, and `date-labels.test.ts` · AC-4 covered by step 5, step 8, and `quick-add-sheet.test.tsx` · AC-5 covered by step 6 and `queries.test.ts` · AC-6 covered by step 6 and `activity.test.tsx` · AC-7 covered by step 7, step 8, and `transaction-detail-sheet.test.tsx` · AC-8 covered by steps 2, 4, 5, 8, and command checks
