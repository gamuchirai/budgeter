# Verify: loans tracker and payment logging · spec 0008 · updated 2026-12-07
_Steps derived from spec 0008 acceptance criteria and value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Open `Loans` tab with zero active household rows -> expect `"No household set up yet"` and `+ Add Loan` hidden -> AC-1
- [ ] Open `Loans` tab with zero active loans -> expect summary card (`$0.00` remaining, `$0.00` paid this month) and `"Add your first loan"` CTA -> AC-1
- [ ] Tap `+ Add Loan`, create `$12,000` Car Loan (`$420` min payment, due in 3 days, APR `5.49%`) -> expect toast, `$12,000.00` remaining, `Due soon` warning badge, `0% paid off`, emerald bar -> AC-2, AC-3, AC-7
- [ ] Verify 3 tier sort order (unpaid `overdue`/`due_soon`/`upcoming` by due date, then `paid_this_cycle`, then `paid_off` by name) and `320pt` viewport fit -> AC-1, AC-2, AC-8
- [ ] Tap loan card to open `LoanDetailSheet` -> verify terms (`Original`, `Remaining`, `Paid to date`, `Lender`, `APR` with `0%`/`Not set` cases, `Due day`, `Next due date`) and recent payments list (`'?'` / `'Former member'` fallback) -> AC-4
- [ ] Tap `Edit Loan` inside `LoanDetailSheet` -> verify `LoanDetailSheet` closes before `LoanFormModal` opens; save blank lender -> verify normalized to `null` -> AC-3, AC-4
- [ ] Tap `Log Payment` on loan card or `Pay` on Home's `LoanReminderBanner` -> verify `QuickAddSheet` opens in `Loan Payment` mode with loan selected and `420` prefilled -> AC-5
- [ ] Toggle `Extra Principal Payment` on, save payment -> verify `Car Loan (Extra)` in Activity, reduced remaining principal, `Paid this cycle · Next ...` footer, cleared Home reminder banner, and `"Payment logged"` toast -> AC-5, AC-6, AC-7
- [ ] Overpay remaining principal -> verify remaining clamps at `$0.00`, `100% paid off`, `Paid Off` badge, and `Paid in full` footer (while `99%` cap holds when `remainingPrincipalCents > 0`) -> AC-2, AC-6
- [ ] Switch household currency to `JPY` -> verify `.` key is omitted, quick chips scale to `+500..+10000`, and decimals are rejected -> AC-5, AC-8
- [ ] Tap `Delete Loan` -> `Confirm Delete` in `LoanDetailSheet` -> verify loan disappears while historical `loan_payment` rows remain in `Paid this month` and `Activity` -> AC-1, AC-4
- [ ] Test cross year `budgetResetDay` window (`budgetResetDay = 15` in Dec -> Jan due date shows `, YYYY`) and Feb 28/29 clamping for `dueDayOfMonth = 31` -> AC-2, AC-8

## Commands
- [ ] `npm run typecheck` -> passes with zero errors -> AC-8
- [ ] `npm run lint` -> passes with zero errors -> AC-8
- [ ] `npx jest __tests__/features/loans/loans.test.ts __tests__/app/loans.test.tsx __tests__/features/transactions/quick-add-sheet.test.tsx` -> all unit and RNTL tests pass -> AC-1 to AC-8

## Acceptance-criteria coverage
- AC-1 covered by empty/error/summary/sort checks · AC-2 covered by card badge/payoff/viewport checks · AC-3 covered by `LoanFormModal` and repository bounds · AC-4 covered by `LoanDetailSheet` terms/payments/delete checks · AC-5 covered by `QuickAddSheet` `Loan Payment` prefill/JPY/empty-loan checks · AC-6 covered by payment submission/overpay/banner clear checks · AC-7 covered by reactive `dataRevision`/toast/pull-to-refresh · AC-8 covered by `typecheck`, `lint`, `jest`, and auth/token checks
