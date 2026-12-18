# Verify: envelope budgeting & salary splitting · spec 0015 · updated 2026-12-18
_Steps derived from spec 0015 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Log `$3,000` income in Quick Add → confirm **Split into Envelopes** opens with prefilled percentages, adjust one amount manually, confirm split → verify Ready to Assign drops and `Home` shows **Left in Envelopes** + **Ready to Assign** → AC-3, AC-7
- [ ] Spend `$180` of a `$200` Groceries envelope in period 1, switch to period 2 → verify `$20.00` carried over appears on Groceries and `Ready to Assign + Left in Envelopes === Total Cash Remaining` → AC-2
- [ ] Attempt a `$120` expense in a `$90` envelope in Quick Add → confirm `$30.00` shortfall prompt appears, pick a cover envelope → verify atomic transfer + expense save leaves `$0.00` (not negative) → AC-4
- [ ] Open `Budgets` → tap **Transfer**, move `$50` between envelopes → open `BudgetDetailSheet`, verify transfer appears and soft delete succeeds (or blocks if funds were spent) → AC-5
- [ ] Open **Split Rules** as admin vs non admin member → verify admin can save percentages (`<= 100%`) and choose the loan payment envelope, while non admin sees read only percentages → AC-6, AC-7
- [ ] Log a loan payment via Quick Add → verify it draws from `Debt & Loans` (`${householdId}_loan_envelope`) by default, then switch the loan envelope in **Split Rules** and verify new payments draw from the selected envelope without altering history → AC-7

## Commands
- [x] `npx jest __tests__/features/envelopes/` → all unit and component tests pass → AC-1 to AC-7
- [x] `npx jest __tests__/features/sync/engine.test.ts __tests__/app/budgets.test.tsx __tests__/features/home/home-components.test.tsx __tests__/features/transactions/quick-add-sheet.test.tsx` → all suites pass → AC-1 to AC-7
- [x] `npm run lint` → 0 errors → AC-1 to AC-7
- [ ] `npm --prefix functions exec jest __tests__/envelopes-rules.test.ts` (with `FIRESTORE_EMULATOR_HOST`) → all Firestore rules tests pass → AC-1, AC-6

## Acceptance-criteria coverage
- AC-1 schema, migration, sync, and rules covered by `envelopes-rules.test.ts` and `engine.test.ts` · AC-2 rollover math covered by `envelopes.test.ts` and period 2 UI step · AC-3 salary split covered by `envelopes.test.ts`, `envelope-components.test.tsx`, and Quick Add income UI step · AC-4 shortfall cover covered by `envelopes.test.ts`, `envelope-components.test.tsx`, and Quick Add shortfall step · AC-5 transfers covered by `envelopes.test.ts`, `envelope-components.test.tsx`, and `Budgets` transfer step · AC-6 admin split rules covered by `envelopes.test.ts`, `envelopes-rules.test.ts`, and Split Rules UI step · AC-7 Home/Budgets reconciliation & loan envelope routing covered by `envelopes.test.ts`, `envelope-components.test.tsx`, and loan payment UI step.
