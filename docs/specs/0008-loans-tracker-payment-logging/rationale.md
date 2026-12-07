# Rationale for 0008: Loans tracker and payment logging

## Context

> ⚠️ Premise note: This feature builds on the `(tabs)` navigation shell and `Home` `LoanReminderBanner` specified in [0005](../0005-navigation-shell-home-dashboard/index.md), the `QuickAddSheet` and `DatePickerSheet` specified in [0006](../0006-quick-add-activity-ledger/index.md), and the authentication session store specified in [0004](../0004-auth-household-onboarding/index.md). Because those earlier slices are not yet built in `src/`, Slice 4 defines clean contracts against `useAppStore`, SQLite active household queries, and an optional auth user bridge so it compiles and tests cleanly alongside them.

Hearth families need a clear view of household debts (mortgages, car loans, student loans, cards) alongside a fast way to log regular or extra principal payments while offline. Spec `0003` already established the `loans` and `transactions` SQLite tables, Firestore Security Rules, and basic repositories (`createLoan`, `updateLoan`, `softDeleteLoan`, `createTransaction`), plus `listLoansWithRemainingPrincipal()`. However, there is currently no `Loans & Debt` UI, no loan form or detail view, no cycle aware urgency calculation (`Overdue` vs `Due soon` vs `Paid Off`), and no `Loan Payment` mode wired into `QuickAddSheet`.

Every number on `Loans & Debt` must stay consistent with `Home` and `Activity` (`budgetResetDay` period windows, integer minor units, `JPY` zero decimal rules, and month end clamping for `dueDayOfMonth` `29..31`), without adding native dependencies that force an EAS dev client rebuild or changing the synced Firestore schema unnecessarily.

## Options considered

### Option 1: Reuse Spec 0003 schema, extend Spec 0006 QuickAddSheet with Loan Payment mode, and add pure SQLite loan snapshot queries

Keep the existing `loans` and `transactions` tables untouched (tagging extra principal payments via `'${loan.name} (Extra)'` in `transactions.title`), extend Spec `0006`'s `QuickAddSheet` (`@gorhom/bottom-sheet`) with the third `'loan_payment'` segment and `useAppStore` global `Toast` state, and build `Loans & Debt` plus `LoanFormModal` and `LoanDetailSheet` (React Native `Modal`) on pure SQLite snapshot queries.

**Pros**:
- Zero Drizzle SQLite migration, zero Firestore schema or security rule changes, and zero new native dependencies beyond what Spec `0006` already uses.
- Eliminates throwaway duplicate keypad and date picker UI by reusing Spec `0006`'s `QuickAddSheet`, `DatePickerSheet`, `applyKeypadInput`, and `getQuickChipAmounts`.
- Keeps `Home`, `Loans`, and `Activity` totals strictly consistent via shared `getBudgetPeriodWindow()`, `formatCurrencyCents()`, and `useAppStore.dataRevision`.

**Cons**:
- Implementing `Loan Payment` in `QuickAddSheet` assumes Slice 2 (Spec `0006`) lands in `src/` before or alongside Slice 4.
- Extra principal payments are identified by transaction title suffix (`' (Extra)'`) rather than a dedicated boolean column.
- `LoanFormModal` and `LoanDetailSheet` use React Native `Modal` (matching Spec `0007`) and must close before presenting a child modal on iOS.

### Option 2: Add schema migration for extra principal flag and build a separate standalone LoanPaymentModal

Add an `isExtraPrincipal` column to `transactions` (with Drizzle migration, `zod` sync schema updates, and `firestore.rules` updates) and build a standalone `LoanPaymentModal` with its own keypad and date picker separate from Spec `0006`'s `QuickAddSheet`.

**Pros**:
- Structured `isExtraPrincipal` field for future filtering and complete UI independence from Slice 2.

**Cons**:
- Duplicates keypad, `JPY` chip scaling, `DatePickerSheet`, and member picker already specified in Spec `0006`, creating immediate cleanup work and inconsistent UX between `Home` `Pay` and `+` Quick Add.
- Requires coordinated changes across Drizzle migrations, `sync/schemas.ts`, and `firestore.rules` just for an optional payment label.

### Option 3: Loans UI only in Slice 4, deferring payment logging

Build `Loans & Debt`, `LoanFormModal`, and `LoanDetailSheet` in Slice 4, leaving `Log Payment` and `Home` `Pay` stubbed.

**Pros**:
- Smallest initial UI surface in Slice 4.

**Cons**:
- Fails the Tracer Bullet principle and Slice 4's core goal: users cannot log a loan payment, reduce remaining principal, or clear the `Home` reminder banner.

## Rationale

Option 1 best fits Hearth's Tracer Bullet build approach and the existing specs (`0003` through `0007`). Reusing Spec `0003`'s `loans` and `transactions` tables avoids risky schema and Firestore rule churn for an `' (Extra)'` distinction that the prototype already represents in the transaction title. Plugging `Loan Payment` directly into Spec `0006`'s `QuickAddSheet` matches the prototype's three mode sheet (`Expense`, `Income`, `Loan Payment`), reuses its `JPY` quick chips and `DatePickerSheet`, and prevents building a throwaway keypad modal.

Targeted design decisions resolve edge cases cleanly before implementation:
- **Three tier sorting and `Paid this cycle` clarity**: Separating unpaid current cycle loans, `paid_this_cycle` loans (`Paid this cycle · Next {MMM D}`), and `paid_off` loans (`Paid in full`) keeps urgent unpaid bills at the top while still allowing extra principal payments on any loan with `remainingPrincipalCents > 0`.
- **Global `Toast` host in `useAppStore`**: Hosting one `<Toast />` overlay in `src/app/(tabs)/_layout.tsx` ensures `"Payment logged"` and loan CRUD confirmations display cleanly even after modals or bottom sheets dismiss.
- **Exact parsers, `danger` token, and iOS modal safety**: Splitting numeric strings without float math prevents rounding errors on large balances, `badgeDangerBg` (`#FEE2E2`) gives `Overdue` badges crisp contrast without hardcoded hex colors, closing `LoanDetailSheet` before opening child sheets avoids iOS nested `<Modal>` deadlocks, and gating pre auth member fallback strictly on `firebaseAuth().currentUser === null` prevents member spoofing once auth is signed in.
