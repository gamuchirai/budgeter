# 0015. Envelope budgeting and salary splitting

**Date**: 2026-12-18
**Status**: In Progress

## Summary

Hearth evolves monthly category spending caps into physical cash style envelopes funded by your recorded income. When you log a salary, you can split it automatically using admin configured percentages or adjust amounts manually before confirming. Unspent envelope money rolls over across periods, expenses cannot leave an envelope negative without transferring money in to cover the shortfall, and any family member can move money between envelopes.

## Requirements

**User stories**:
- As a household member, I want to split incoming salaries into category envelopes using saved percentages or manual amounts so every dollar has a clear job and unassigned cash stays visible.
- As a household member, I want unspent envelope balances to carry over across periods and to transfer money between envelopes (including covering shortfalls right inside Quick Add) so no envelope ever goes negative.
- As a household admin, I want to configure the default salary split percentages for each envelope category so family members can auto split paychecks consistently.

**Acceptance criteria**:
- **AC-1**: `src/db/schema.ts` and `drizzle/` add an additive migration introducing two synced tables: `envelope_transfers` (`id` UUIDv4, `householdId`, `memberId`, `fromCategoryId` nullable, `toCategoryId` nullable, `amountCents` integer `1..999_999_999`, `note` nullable max `1000` chars, `occurredAtMs`, `createdAtMs`, `updatedAtMs`, `deletedAtMs`, indexed on `(householdId, occurredAtMs)`) and `envelope_split_rules` (`id` `${householdId}_${categoryId}`, `householdId`, `categoryId`, `splitBasisPoints` integer `0..10000`, `createdAtMs`, `updatedAtMs`, `deletedAtMs`), plus additive columns `categories.isLoanEnvelope` (boolean default `false`, optional/defaulted in `categoryDocSchema` for legacy docs), `households.envelopeModeEnabledAtMs` (nullable integer), and `households.loanEnvelopeCategoryId` (nullable text); updates `truncateAllTables()` in `src/db/client.ts`, `hasFinancialHistory()` in `src/features/households/repository.ts`, `transactionDocSchema` (allowing non null `categoryId` on `loan_payment`), and `sync_outbox` / `syncEngine` parent ordering; and updates `firestore.rules` (via `firestore-rules-author`) so any active member can write `envelope_transfers` (enforcing `memberId == callerMemberId()` on create and soft delete only on update) while only household admins can write `envelope_split_rules`.
- **AC-2**: Pure query functions compute **Ready to Assign** cumulatively from `envelopeModeEnabledAtMs` (treating pre existing Spec `0007` `budgets` before activation as legacy caps so they do not lock out new paychecks, while deducting any unbudgeted or deleted category `expense` and `loan_payment` outflows so `Ready to Assign + Left in Envelopes` always reconciles with cash remaining) and compute each active expense envelope's **Available Balance** for `selectedPeriod` as `priorPeriodsNetCents + fundedThisPeriodCents + transfersInCents - transfersOutCents - spentThisPeriodCents` using `occurredAtMs` inside `[startMs, endMs)` (consistent with `households.budgetResetDay`).
- **AC-3**: Recording an `income` transaction offers an immediate **Split into Envelopes** step (and `Budgets` displays a **Split Salary** action whenever `Ready to Assign > 0`), prefilling amounts from `envelope_split_rules.splitBasisPoints` (`Math.floor(baseCents * splitBasisPoints / 10000)`, distributing rounding remainder cents by `sortOrder ASC, name ASC, id ASC` when percentages sum to `10000`, and skipping `$0` rows) while allowing manual edits before atomically inserting additive `envelope_transfers` rows (`fromCategoryId: null`, `toCategoryId: categoryId`).
- **AC-4**: Saving or updating an `expense` (or `loan_payment` routed via `logLoanPayment` to the shared `Debt & Loans` envelope) whose `amountCents` exceeds the target envelope's current Available Balance never leaves the envelope negative locally: `QuickAddSheet` displays the exact shortfall and uses a discriminated `shortfallCover` option (`none` | `ready_to_assign` | `category`) to atomically create an `envelope_transfers` row alongside the transaction in one SQLite transaction, while `updateTransaction`, `softDeleteEnvelopeTransfer`, and `upsertBudget` enforce non negative balance invariants; if concurrent offline sync ever leaves an envelope negative, the UI displays a `Needs Cover` badge with a one tap transfer action.
- **AC-5**: Any active household member can create or soft delete an `envelope_transfers` record on `Budgets` (via a **Transfer** sheet and the transfer list inside `BudgetDetailSheet`) to move money between two active expense envelopes or between Ready to Assign (`null` category) and an envelope, validating `amountCents > 0`, `fromCategoryId !== toCategoryId`, and sufficient available balance in the source (and preventing soft deletion if the destination has already spent those funds).
- **AC-6**: Only household admins (`members.role === 'admin'`) can edit `envelope_split_rules` (enforced in `updateCategorySplitRules`, `firestore.rules`, and UI, with `sum(splitBasisPoints) <= 10000` across all active expense categories), while non admin members see read only percentages and receive `FORBIDDEN` if a write is attempted.
- **AC-7**: `Home` (`SafeToSpendCard` showing **Left in Envelopes** as the hero figure alongside **Ready to Assign**) and `Budgets` (showing envelope available balances, carried over amounts, **Split Salary**, **Transfer**, and **Unassigned Spending**) stay reconciled, and users can set and change which active expense envelope is responsible for loan payments (`households.loanEnvelopeCategoryId`, defaulting to the deterministic `Debt & Loans` envelope `${householdId}_loan_envelope` when unset or deleted, with `logLoanPayment` stamping `transactions.categoryId` to the chosen envelope so changing it later does not scramble past periods).

## Decision

**Chosen option**: Option 1: Additive `envelope_transfers` and `envelope_split_rules` with computed rollover (strangler)

We will fund salary splits and envelope moves via additive `envelope_transfers` rows bucketed by `occurredAtMs`, isolate admin split percentages in `envelope_split_rules`, key the shared `Debt & Loans` envelope deterministically, and compute Ready to Assign and carried over balances dynamically from the ledger.

**Implementation skills**: `expo-router` (`expo/skills`, `.agents/skills/expo-router/`) · `expo-design-system` (`expo/skills`, `.agents/skills/expo-design-system/`) · `styling-nativewind-v4-expo` (`tristanmanchester/agent-skills`, `.agents/skills/styling-nativewind-v4-expo/`)

## Feature design

**Data model sketch**:
- `households` (extended): add nullable `envelopeModeEnabledAtMs` (`integer`, nullable) and nullable `loanEnvelopeCategoryId` (`text`, nullable; points to the active expense category responsible for loan payments, falling back to `${householdId}_loan_envelope`).
- `categories` (extended): add `isLoanEnvelope` (`integer` boolean mode, not null, default `false`); default `Debt & Loans` envelope uses deterministic ID `${householdId}_loan_envelope`.
- `envelope_split_rules` (new synced table): `id` (`${householdId}_${categoryId}`), `householdId` (text), `categoryId` (text), `splitBasisPoints` (`integer`, `0..10000`), `createdAtMs`, `updatedAtMs`, `deletedAtMs`. Constraint: sum across active expense categories `<= 10000`.
- `envelope_transfers` (new synced table): `id` (UUIDv4 PK), `householdId`, `memberId`, `fromCategoryId` (nullable; `null` = Ready to Assign), `toCategoryId` (nullable; `null` = Ready to Assign), `amountCents` (`integer`, `1..999_999_999`), `note` (text nullable, max `1000`), `occurredAtMs` (integer), `createdAtMs`, `updatedAtMs`, `deletedAtMs`. Index on `(householdId, occurredAtMs)`.
- `budgets` (existing): retained for legacy Spec `0007` allocations prior to `envelopeModeEnabledAtMs`.

**API / repository surface**:
| Surface | Method / Action | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `envelopeQueries` | `getEnvelopeSnapshot` | `householdId`, `referenceDate`, `budgetResetDay` | `readyToAssignCents`, `leftInEnvelopesCents`, per category `carriedOverCents`, `fundedCents`, `transfersNetCents`, `spentCents`, `availableCents`, `needsCover` | Active member | `VALIDATION_ERROR`, `STORAGE_ERROR` |
| `envelopeTransferRepo` | `listEnvelopeTransfers` / `createEnvelopeTransfer` / `softDeleteEnvelopeTransfer` | `householdId`, `actorMemberId`, `fromCategoryId`, `toCategoryId`, `amountCents`, `note`, `occurredAtMs` | `EnvelopeTransferRow` + outbox entry | Active member | `VALIDATION_ERROR` (bounds, same source/target, insufficient balance), `NOT_FOUND` |
| `splitRuleRepo` | `updateCategorySplitRules` | `householdId`, `actorMemberId`, `splits[]` (`categoryId`, `splitBasisPoints`) | `EnvelopeSplitRuleRow[]` + outbox | Household `admin` only | `FORBIDDEN`, `VALIDATION_ERROR` (duplicate IDs, sum `> 10000`) |
| `envelopeActions` | `applySalarySplit` | `householdId`, `actorMemberId`, `allocations[]` (`categoryId`, `amountCents`), `occurredAtMs` | Created `EnvelopeTransferRow[]` (`fromCategoryId: null`) | Active member | `VALIDATION_ERROR` (exceeds `Ready to Assign`) |
| `transactionRepo` | `createTransactionWithShortfallTransfer` | Transaction input + `shortfallCover` (`none` \| `ready_to_assign` \| `category`) | `{ transaction, transfer? }` atomic | Active member | `VALIDATION_ERROR` (insufficient envelope & cover balance) |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| `getEnvelopeSnapshot` | `readyToAssignCents` | Derived from `envelopeModeEnabledAtMs`: `incomeCents - transfersFromRtaCents + transfersToRtaCents - unbudgetedAndDeletedOutflowCents` |
| `getEnvelopeSnapshot` | `availableCents` per category | Derived: `priorPeriodsNetCents + fundedThisPeriodCents + transfersInCents - transfersOutCents - spentThisPeriodCents` using `occurredAtMs`, `households.budgetResetDay`, and `toLocalCalendarDate(new Date())` |
| `applySalarySplit` | Prefilled `amountCents` per envelope | Derived from `baseCents` (`incomeAmountCents` on post income split or `readyToAssignCents` on `Budgets`) and `envelope_split_rules.splitBasisPoints` (`Math.floor`), tie broken by `sortOrder ASC, name ASC, id ASC` |
| `createTransactionWithShortfallTransfer` | `shortfallCents` | Derived: `Math.max(0, input.amountCents - targetEnvelope.availableCents)` from `getEnvelopeSnapshot` |
| `createTransactionWithShortfallTransfer` | Target envelope for `loan_payment` | `transactions.categoryId` (stamped by `logLoanPayment` from `households.loanEnvelopeCategoryId` or `${householdId}_loan_envelope` fallback; legacy `null` rows fall back to the active loan envelope) |

**Key invariants**:
- Local writes (`createTransactionWithShortfallTransfer`, `updateTransaction`, `logLoanPayment`, `createEnvelopeTransfer`, `softDeleteEnvelopeTransfer`, `upsertBudget`) never leave any active envelope with `availableCents < 0`.
- `sum(envelope_split_rules.splitBasisPoints)` across active expense categories in a household must stay `<= 10000`.
- `envelope_transfers` requires at least one of `fromCategoryId` or `toCategoryId` to be non null, `fromCategoryId !== toCategoryId`, and `amountCents` in `1..999_999_999`.
- `Ready to Assign + Left in Envelopes === Total Cash Remaining` holds across all periods from `envelopeModeEnabledAtMs`.

**Security model**:
- Household isolation enforced by `householdId` membership checks in local repositories and `firestore.rules`.
- **Admin only**: writing `envelope_split_rules` and `categories.isLoanEnvelope` requires `members.role === 'admin'` locally and in `firestore.rules`.
- **Any active member**: creating/soft deleting `envelope_transfers`, splitting salaries, and covering shortfalls are permitted for both `admin` and `member` roles (`memberId == callerMemberId()` on Firestore `create`).

**Critical test scenarios**:
- Happy path: Log \$3,000 income, auto split by saved percentages (and edit one amount manually), verify Ready to Assign drops to \$0 and multiple paychecks in one month sum cleanly; verifies **AC-3**.
- Rollover & transfer: Spend \$180 of a \$200 Groceries envelope in month 1, verify month 2 starts with \$20 carried over; transfer \$50 from Transport to Groceries; verifies **AC-2**, **AC-5**.
- Shortfall coverage & sync recovery: Attempt a \$120 expense in a \$90 envelope, confirm `shortfallCover` moves \$30 atomically; simulate concurrent offline spend leaving `-1000` cents and verify `Needs Cover` badge appears; verifies **AC-4**.
- Loan payment routing: Log a `loan_payment` via `logLoanPayment` and confirm it draws from `${householdId}_loan_envelope` by default; change `households.loanEnvelopeCategoryId` to another active expense envelope and verify new loan payments draw from the newly selected envelope without altering historical balances; verifies **AC-7**.
- Auth / permission: Non admin member attempts `updateCategorySplitRules` and receives `FORBIDDEN` locally and `permission-denied` in Firestore Rules emulator tests while still able to edit regular categories; verifies **AC-6**, **AC-1**.

## Build plan

1. [x] Add `envelope_transfers`, `envelope_split_rules`, `categories.isLoanEnvelope`, `households.envelopeModeEnabledAtMs`, and `households.loanEnvelopeCategoryId` in `src/db/schema.ts`, generate the additive Drizzle SQL migration, update `truncateAllTables()`, `hasFinancialHistory()`, Zod sync schemas (with legacy `categories` defaults and `loan_payment` `categoryId` support), `syncEngine`, and delegate `firestore.rules` updates to `firestore-rules-author`, satisfies **AC-1**.
2. [x] Implement pure envelope rollover and Ready to Assign ledger queries (`getEnvelopeSnapshot`) plus `applySalarySplit`, `createEnvelopeTransfer`, `softDeleteEnvelopeTransfer`, `listEnvelopeTransfers`, deterministic `${householdId}_loan_envelope` provisioning, `setLoanPaymentEnvelope` (`households.loanEnvelopeCategoryId`), and admin guarded `updateCategorySplitRules` with `sync_outbox` enqueueing, satisfies **AC-2**, **AC-5**, **AC-6**, **AC-7**.
3. [x] Wire atomic shortfall detection and `shortfallCover` transfer into `QuickAddSheet`, `createTransactionWithShortfallTransfer`, `updateTransaction`, and `logLoanPayment`, plus the sequential post income **Split into Envelopes** flow with percentage prefill, tie breaking, and manual overrides, satisfies **AC-3**, **AC-4**, **AC-7**.
4. [x] Update `Home` (`SafeToSpendCard` showing **Left in Envelopes** and **Ready to Assign**) and `Budgets` (envelope available balances, carried over amounts, `Needs Cover` badges, **Split Salary** and **Transfer** sheets, `BudgetDetailSheet` transfer list/delete, loan payment envelope selector, and admin split percentage editor), satisfies **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**.
5. [x] Add Jest unit tests (rollover math, rounding tie breaker, multi paycheck LWW safety, shortfall atomicity, negative balance guards, admin rules), Firestore Rules emulator tests, and RNTL component tests for Quick Add shortfall, Salary Split, and Budgets transfer flows, satisfies **AC-1** to **AC-7**.

## Consequences

**Positive**:
- True physical cash envelope workflow: every dollar of income is assigned, unspent money carries forward, multi paycheck splits sum cleanly, and envelopes never go silently negative locally.
- Backward compatible with existing Spec `0007` budgets and OTA binaries on the same `runtimeVersion`.

**Negative / tradeoffs**:
- Computing cumulative rollover requires querying historical sums across periods rather than a single month row.
- Concurrent offline spending on two devices can still temporarily sync into a negative balance, requiring the `Needs Cover` recovery prompt.

**Neutral**:
- Existing Spec `0007` `budgets` rows prior to `envelopeModeEnabledAtMs` remain in SQLite as historical records without locking out new salary splits.

## Migration plan

**Strategy**: strangler (additive SQLite migration + backwards compatible sync)
**Phases**:
1. Ship additive Drizzle migration (`envelope_transfers`, `envelope_split_rules`, nullable `households.envelopeModeEnabledAtMs`, default `false` `categories.isLoanEnvelope`) and updated `firestore.rules`.
2. Set `envelopeModeEnabledAtMs` when a household activates envelope mode (or on first salary split) and compute balances from `envelope_transfers` + `transactions` from that point forward.
**Rollback**: Revert app code to Spec `0007` query behavior; additive columns and unused tables are safely ignored by older builds.
**Risks**: Households with older app binaries on the same `runtimeVersion` will ignore new tables until updated via `eas update`; optional/defaulted Zod fields prevent sync failures during mixed version rollouts.
