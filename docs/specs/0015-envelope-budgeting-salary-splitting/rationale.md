# 0015. Rationale: Envelope budgeting and salary splitting

## Context

Hearth currently models budgets as standalone monthly spending caps (`budgets.limitCents`) that reset every billing cycle without reading `income` transactions or carrying unspent balances forward. On `Home`, `SafeToSpendCard` switches between total budgeted caps and period income, which leaves unassigned salary invisible once any budget exists and allows budgeted caps to exceed actual cash earned. Meanwhile, `loan_payment` transactions reduce `Home` cash remaining without drawing from any budget category.

For households that split each salary into physical envelopes (such as groceries, bills, medicals, and transport), the money placed inside an envelope is the real spending limit. Without income backed allocation, rollover, and envelope transfers, users cannot tell how much salary remains unassigned, cannot carry savings from one month to the next, and cannot cover an unexpected bill by moving money from another envelope.

The existing system runs offline first on `expo-sqlite` with Drizzle ORM, syncs via `sync_outbox` to Firebase Firestore under `firestore.rules`, and ships JavaScript updates over the air (`eas update`). Any data model change must therefore be strictly additive (new tables or nullable columns with defaults) so older binaries on the same `runtimeVersion` never crash, and offline last write wins (`LWW`) merges must never silently overwrite another member's paycheck split or trigger `permission-denied` outbox poison pills.

## Options considered

### Option 1: Additive `envelope_transfers` and `envelope_split_rules` with computed rollover (strangler)

Keep `budgets` for legacy Spec `0007` monthly allocations, fund salary splits and envelope moves via additive UUIDv4 `envelope_transfers` rows bucketed by `occurredAtMs`, store admin split percentages in a separate `envelope_split_rules` table, and compute carried over balances dynamically from the SQLite ledger.

**Pros**:
- Additive schema migration preserves OTA compatibility and avoids LWW clobbering when two paychecks or two devices split income in the same period.
- Separating `envelope_split_rules` from `categories` prevents `permission-denied` sync poison pills when non admins edit categories.
- Deterministic `${householdId}_loan_envelope` ID eliminates offline duplicate category crashes.

**Cons**:
- Rollover queries aggregate prior `transactions`, `budgets`, and `envelope_transfers` per household, requiring indexed SQLite queries as history grows.
- Two funding sources (`envelope_transfers` from `null` plus legacy Spec `0007` `budgets` rows) exist during the transition window.

### Option 2: Write salary splits into `budgets.limitCents`

Store salary allocations by updating `budgets.limitCents` (`${householdId}_${categoryId}_${monthKey}`) and keep `splitBasisPoints` directly on `categories`.

**Pros**:
- Reuses the existing `budgets` table directly for salary splits.

**Cons**:
- Deterministic monthly `budgets` IDs overwrite each other under LWW when two paychecks or two devices fund the same month offline.
- Admin only `splitBasisPoints` on `categories` breaks non admin category edits under full document `.set()` sync.

### Option 3: Monthly snapshot rollover columns on `budgets`

Store `rolloverCents` directly on each monthly `budgets` row and cascade updates forward whenever a past transaction changes.

**Pros**:
- Single row read per envelope for the active month.

**Cons**:
- Cascading recalculations across future months conflict easily under offline LWW sync between family devices.

## Rationale

Hearth runs offline first on SQLite with Firestore LWW sync and OTA JavaScript updates (`AGENTS.md`). Funding salary splits through additive UUIDv4 `envelope_transfers` rows instead of overwriting monthly `budgets` rows prevents biweekly paychecks and multi device splits from clobbering each other. Isolating admin split percentages in `envelope_split_rules` avoids `permission-denied` outbox failures when non admins edit categories, and keying `Debt & Loans` deterministically prevents unique index collisions across offline devices.
