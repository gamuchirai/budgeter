# 0003. Data model and local sync

**Date**: 2026-12-06
**Status**: Proposed

## Summary

Hearth stores all household money records on your phone in a local SQLite database so logging expenses stays fast and works without a connection. Every local save writes both the record and a matching outbox entry together, then syncs quietly with Firebase Firestore across family devices using last write wins conflict rules and soft delete timestamps. Sensitive receipt text and local photo paths stay only on the device that scanned them, while Cloud Functions and Firestore Security Rules keep every family isolated to its own household.

## Rationale

Reasoning, rejected options, and full design context live in [rationale.md](rationale.md).

## Requirements

**User stories**:
- As a household member, I want every expense, income, budget, loan, and receipt change saved immediately to local storage and queued for sync so my phone responds instantly even when offline.
- As a family member sharing a household across devices, I want remote edits and removals from other members to merge reliably without drifting budget totals, leaking data between accounts, or exposing records to other families.

**Acceptance criteria**:
- **AC-1**: Drizzle SQLite schema (`src/db/schema.ts`) and bundled `.sql` migrations (`drizzle/`) define all 7 synced domain tables (`households`, `members`, `categories`, `budgets`, `loans`, `transactions`, `receipts`) plus 2 local only tables (`sync_outbox`, `sync_state`) using client generated UUIDv4 primary keys, integer minor units (`*_cents`), epoch millisecond timestamps, `deletedAtMs` soft delete columns, partial unique indexes for active `categories` and `budgets`, and composite query indexes on `transactions`.
- **AC-2**: `src/db/client.ts` runs bundled Drizzle migrations safely on startup and exports typed feature repositories (`households`, `members`, `categories`, `budgets`, `loans`, `transactions`, `receipts`) returning discriminated `Result<T, StorageError>` values that commit each create, edit, or soft delete together with a `sync_outbox` row inside one atomic SQLite transaction.
- **AC-3**: `@react-native-firebase/firestore` disables its built in disk persistence (`persistence: false`) so SQLite plus `sync_outbox` remains the sole offline cache, while pure JS UUIDv4 generation and `zod` runtime schemas validate outgoing mutations and incoming Firestore documents without needing a native dev client rebuild.
- **AC-4**: Outbox push coalesces pending mutations per entity, flushes in parent before child order via Firestore `WriteBatch` (chunked at 500 operations) stamping `lastOutboxId` (`sync_outbox.id`) and `serverUpdatedAt` (`FieldValue.serverTimestamp()`), strips local only receipt fields (`localImageUri`, `ocrRawText`) before upload, and exposes live `syncStatus`, `pendingCount`, and `lastSyncedAtMs` through `useSyncStore`.
- **AC-5**: Sync pull downloads full household history during join bootstrap (`bootstrapComplete = 1`), runs foreground Firestore `onSnapshot` listeners plus `AppState` resume and reconnect recovery, filters incremental pulls by `serverUpdatedAt > lastPullCursorMs`, resolves conflicts via last write wins on `updatedAtMs`, preserves local `localImageUri` and `ocrRawText` when merging remote receipt updates, and skips remote snapshots older than any pending local outbox mutation for that entity.
- **AC-6**: Non retryable push errors (such as `permission-denied` or `invalid-argument`) mark the failing `sync_outbox` row `failed` after 1 attempt so healthy queued writes behind it still flush, while transient network or `unavailable` errors retry with capped exponential backoff (`2000ms` up to `300000ms`).
- **AC-7**: Dynamic SQLite read queries compute monthly category budget spent, period income and expense totals, per member totals, and loan remaining principal (`max(0, originalPrincipalCents - sum(loan_payment))`) from active `transactions` within the active period derived from `occurredAtMs` (device local calendar) and `households.budgetResetDay` (`1..28`), with zero stored rollup counter columns.
- **AC-8**: Signing out or switching accounts wipes all 9 SQLite tables atomically and resets `sync_state` and `useSyncStore` before loading another user so financial records never leak across accounts on a shared device.
- **AC-9**: Firebase Cloud Functions v2 (`functions/src/household/`) implement authenticated `createHousehold` (seeding default `categories`, creating the `admin` member, generating a 6 character CSPRNG `inviteCode`, and writing `users/{uid}` plus `invites/{code}`), `joinHouseholdByCode`, `rotateInviteCode`, and `removeMember` via Admin SDK so clients can never enumerate households or self assign tenants.
- **AC-10**: Firestore Security Rules (`firestore.rules`, wired into `firebase.json` for Local Emulator Suite) restrict every `households/{householdId}` subcollection read and write to active household members matching `users/{uid}`, enforce `admin` only writes on household settings, `inviteCode`, and member removals, block client writes to `users/{uid}`, `invites/{code}`, and `members.role`, and enforce monotonic `updatedAtMs` checks on updates.

## Decision

**Chosen option**: Option 1: Transactional SQLite outbox with Firestore subcollections and callable membership gate

We will use SQLite (`expo-sqlite` plus Drizzle ORM) as the single local UI read and write store with Firestore disk persistence disabled, syncing typed UUIDv4 records through an atomic `sync_outbox` queue to household scoped Firestore subcollections guarded by Cloud Functions v2 membership callables and Firestore Security Rules.

## Feature design

**Data model sketch**:

*Synced domain tables (stored identically in SQLite and `households/{householdId}/...`, with `receipts` local only columns stripped on push)*:

| Table | PK | Foreign keys | Key columns & constraints |
|---|---|---|---|
| `households` | `id` (`text`, UUIDv4) | None (root tenant) | `name` (`text` req), `baseCurrency` (`text` req), `budgetResetDay` (`integer` req, `1..28`), `inviteCode` (`text` req, 6 chars), `inviteCodeUpdatedAtMs` (`integer` req), `createdAtMs`, `updatedAtMs`, `deletedAtMs` (`integer` null) |
| `members` | `id` (`text`, UUIDv4) | `householdId` -> `households.id` | `userId` (`text` req, unique Firebase UID), `displayName` (`text` req), `avatarColor` (`text` req), `role` (`'admin' \| 'member'`), `alert80PctEnabled` (`integer` bool, default `1`), `billDueAlertsEnabled` (`integer` bool, default `1`), `createdAtMs`, `updatedAtMs`, `deletedAtMs` |
| `categories` | `id` (`text`, UUIDv4) | `householdId` -> `households.id` | `name` (`text` req), `kind` (`'expense' \| 'income'`), `icon` (`text` req), `colorToken` (`text` req), `isDefault` (`integer` bool, default `0`), `sortOrder` (`integer` req), `createdAtMs`, `updatedAtMs`, `deletedAtMs`; partial unique `(householdId, kind, name)` where `deletedAtMs IS NULL` |
| `budgets` | `id` (`text`, UUIDv4) | `householdId` -> `households.id`, `categoryId` -> `categories.id` | `monthKey` (`text` req, `'YYYY-MM'`), `limitCents` (`integer` req, `> 0`), `createdAtMs`, `updatedAtMs`, `deletedAtMs`; partial unique `(householdId, categoryId, monthKey)` where `deletedAtMs IS NULL` |
| `loans` | `id` (`text`, UUIDv4) | `householdId` -> `households.id` | `name` (`text` req), `lender` (`text` null), `originalPrincipalCents` (`integer` req, `> 0`), `interestRateBps` (`integer` null), `minimumPaymentCents` (`integer` null), `dueDayOfMonth` (`integer` req, `1..31`), `reminderDismissedMonth` (`text` null, `'YYYY-MM'`), `createdAtMs`, `updatedAtMs`, `deletedAtMs` |
| `transactions` | `id` (`text`, UUIDv4) | `householdId` -> `households.id`, `memberId` -> `members.id`, `createdByMemberId` -> `members.id`, `categoryId` -> `categories.id` (null), `loanId` -> `loans.id` (null) | `type` (`'expense' \| 'income' \| 'loan_payment'`), `amountCents` (`integer` req, `> 0`), `title` (`text` req), `note` (`text` null), `occurredAtMs` (`integer` req), `hasReceipt` (`integer` bool, default `0`), `createdAtMs`, `updatedAtMs`, `deletedAtMs`; indexes `(householdId, occurredAtMs)` and `(householdId, categoryId, occurredAtMs)` and `(loanId)` |
| `receipts` | `id` (`text`, UUIDv4) | `householdId` -> `households.id`, `transactionId` -> `transactions.id` (unique `1:1`) | Synced: `merchant` (`text` req), `purchasedAtMs` (`integer` null), `currencyCode` (`text` req), `totalCents` (`integer` req), `taxCents` (`integer` null), `lineItemsJson` (`text` req JSON array), `storagePath` (`text` null), `createdAtMs`, `updatedAtMs`, `deletedAtMs`. Local only: `localImageUri` (`text` null), `ocrRawText` (`text` null) |

*Local only sync tables (SQLite only, never pushed to Firestore)*:
- `sync_outbox`: `id` (`text` PK, UUIDv4 idempotency key), `entityType` (`'household' | 'member' | 'category' | 'budget' | 'loan' | 'transaction' | 'receipt'`), `entityId` (`text` req), `householdId` (`text` req), `op` (`'upsert' | 'delete'`), `payloadJson` (`text` req), `clientUpdatedAtMs` (`integer` req), `attempts` (`integer` default `0`), `status` (`'pending' | 'in_flight' | 'failed'`), `lastError` (`text` null), `nextRetryAtMs` (`integer` null), `createdAtMs` (`integer` req). Index on `(status, nextRetryAtMs, createdAtMs)`.
- `sync_state`: `key` (`text` PK, `'household:<id>'`), `householdId` (`text` null), `lastPullCursorMs` (`integer` default `0`), `lastSyncedAtMs` (`integer` null), `bootstrapComplete` (`integer` bool, default `0`), `schemaVersion` (`integer` default `1`).

*Firestore hierarchy*:
- `users/{userId}`: `{ householdId, memberId, updatedAtMs }` (Admin SDK writes only)
- `invites/{inviteCode}`: `{ householdId, createdByUserId, updatedAtMs }` (Admin SDK writes only)
- `households/{householdId}` plus subcollections `members/{id}`, `categories/{id}`, `budgets/{id}`, `loans/{id}`, `transactions/{id}`, `receipts/{id}` (each synced doc additionally stores `serverUpdatedAt` and `lastOutboxId`)

**State transitions**:
- `sync_outbox.status`: `pending` (enqueued inside domain transaction) -> `in_flight` (claimed by flush lock) -> deleted from `sync_outbox` on Firestore batch ack; OR `pending` with incremented `attempts` plus `nextRetryAtMs` on transient error; OR `failed` after 1 attempt on non retryable error (`permission-denied`, `invalid-argument`).
- Sync pull lifecycle: `unauthenticated` -> `bootstrapping` (`bootstrapComplete = 0`, full collection pull in parent before child order) -> `live` (`bootstrapComplete = 1`, `onSnapshot` listeners + `AppState` resume pull) -> `wiped` (sign out truncates all 9 tables).

**API surface**:

| Surface | Type | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `createHousehold` | Cloud Function callable | `name`, `baseCurrency`, `budgetResetDay`, `displayName`, `avatarColor` | `{ householdId, memberId, inviteCode }` | Firebase Auth token | `unauthenticated`, `already-exists`, `invalid-argument` |
| `joinHouseholdByCode` | Cloud Function callable | `inviteCode` (6 chars), `displayName`, `avatarColor` | `{ householdId, memberId }` | Firebase Auth token | `unauthenticated`, `not-found`, `already-exists` |
| `rotateInviteCode` | Cloud Function callable | `householdId` | `{ inviteCode, inviteCodeUpdatedAtMs }` | Auth + household `admin` | `permission-denied`, `not-found` |
| `removeMember` | Cloud Function callable | `householdId`, `memberId` | `{ removedMemberId }` | Auth + household `admin` | `permission-denied`, `failed-precondition` (cannot remove last admin) |
| Local repositories (`src/features/*/repository.ts`) | TypeScript functions | Typed domain input (`*_cents`, UUIDs) | `Result<T, StorageError>` | Local active session | `VALIDATION_ERROR`, `CONSTRAINT_ERROR`, `NOT_FOUND`, `SQLITE_ERROR` |
| Rollup queries (`src/features/*/queries.ts`) | TypeScript SQLite reads | `householdId`, `referenceDate`, `budgetResetDay` | Category spend, income/expense totals, member totals, remaining loan principal | Local active session | `SQLITE_ERROR` |
| `syncEngine` + `useSyncStore` (`src/features/sync/`) | Sync service + Zustand | `householdId`, `memberId` | `flushOutbox()`, `bootstrap()`, `startListeners()`, `wipeLocalData()`, reactive `{ syncStatus, pendingCount, lastSyncedAtMs, failedCount }` | Active Firebase Auth user | `NETWORK_UNAVAILABLE`, `PERMISSION_DENIED`, `VALIDATION_ERROR` |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| `createHousehold` / `rotateInviteCode` | `inviteCode` (6 chars) | Server CSPRNG (`crypto.randomInt`) excluding ambiguous `0`, `O`, `1`, `I` |
| `createHousehold` / `joinHouseholdByCode` | `userId` | Verified `request.auth.uid` on Cloud Function context |
| `createHousehold` | Default `categories` rows | Deterministic default seed list inside `createHousehold` |
| Local repository `create*` / `update*` | `id` and `sync_outbox.id` | Client pure JS UUIDv4 helper (`src/lib/uuid.ts`) |
| Local repository `create*` / `update*` / `softDelete*` | `updatedAtMs` | `Math.max(Date.now(), existingUpdatedAtMs + 1)` so rapid local edits always advance |
| Outbox push (`WriteBatch`) | `serverUpdatedAt` and `lastOutboxId` | `FieldValue.serverTimestamp()` and `sync_outbox.id` |
| Outbox retry scheduler | `nextRetryAtMs` | `Date.now() + Math.min(300000, 2000 * (2 ** attempts))` |
| Budget period rollup query | Period start and end timestamps | Computed from reference local date plus `households.budgetResetDay` (`1..28`) in device local calendar |
| Category progress query | `spentCents` | `SUM(transactions.amountCents)` for `type = 'expense'`, `categoryId`, `deletedAtMs IS NULL` inside active period window |
| Loan payoff query | `remainingPrincipalCents` | `max(0, loans.originalPrincipalCents - SUM(transactions.amountCents))` for `type = 'loan_payment'`, `loanId`, `deletedAtMs IS NULL` |

**Key invariants**:
- All monetary values are integer minor units (`*_cents`, `amountCents > 0`, `limitCents > 0`, `originalPrincipalCents > 0`) with zero floating point currency math.
- `transactions.type === 'loan_payment'` requires a non null `loanId` and null `categoryId`; `'expense'` and `'income'` require a non null `categoryId` and null `loanId`.
- Every local write to a synced table executes inside one SQLite `db.transaction` alongside its `sync_outbox` insert so UI writes and sync queue never diverge.
- `receipts.localImageUri` and `receipts.ocrRawText` never appear in Firestore payloads (`sync_outbox` serializer strips them before network write, and remote merges preserve existing local values).
- A single active flush lock prevents overlapping outbox pushes, and parents always flush before children (`households` -> `members` -> `categories` -> `budgets` and `loans` -> `transactions` -> `receipts`).
- Signing out clears all 9 SQLite tables and `useSyncStore` state before any new household session begins.

**Security model**:
- Household tenant boundary is `users/{userId}.householdId` plus an active (`deletedAtMs == null`) doc in `households/{householdId}/members/{memberId}` matching `request.auth.uid`.
- Clients cannot create, update, or delete `users/{uid}`, `invites/{code}`, `households/{id}` (create/delete), or `members/{id}.role`; those mutations run exclusively through Cloud Functions v2 Admin SDK callables.
- Only `admin` members can update household settings (`name`, `baseCurrency`, `budgetResetDay`) or invoke `rotateInviteCode` and `removeMember`. Any active member can write `categories`, `budgets`, `loans`, `transactions`, `receipts`, and update only their own `displayName`, `avatarColor`, `alert80PctEnabled`, and `billDueAlertsEnabled`.
- Cloud Functions `createHousehold` and `joinHouseholdByCode` reject users who already belong to an active household (`already-exists`) in v1.
- Regulated or sensitive personal finance data (`transactions`, `receipts`, `ocrRawText`) is private per household, never logged in plain text on error paths, and `ocrRawText` plus `localImageUri` never leave the device.

**Critical test scenarios**:
- Happy path: creating an expense offline writes both `transactions` and `sync_outbox` atomically, updates SQLite budget spent and safe to spend immediately, and flushes to Firestore via `WriteBatch` once online where a second member receives it via `onSnapshot`, verifies **AC-1**, **AC-2**, **AC-4**, **AC-5**, **AC-7**.
- Conflict and outbox edge case: two offline edits to the same budget resolve to the higher `updatedAtMs`, a remote snapshot older than a pending local outbox item is skipped, local `localImageUri` and `ocrRawText` survive a remote receipt metadata update, and a `permission-denied` outbox row isolates as `failed` without blocking valid transactions queued behind it, verifies **AC-3**, **AC-5**, **AC-6**.
- Security and tenant isolation: sign out wipes all 9 SQLite tables cleanly; non members receive `permission-denied` on Firestore reads and writes; regular members cannot rotate `inviteCode`, modify household `baseCurrency`, or escalate `role`; invalid invite codes fail without leaking household IDs, verifies **AC-8**, **AC-9**, **AC-10**.

## Build plan

1. Install pure JS `zod` in root `package.json`, add `src/lib/uuid.ts` and `src/lib/result.ts`, and configure `@react-native-firebase/firestore` with `persistence: false` in a shared Firebase client initializer, satisfies **AC-3**.
2. Author Drizzle SQLite schema (`src/db/schema.ts`), generate bundled `.sql` migrations (`drizzle/`), wire startup migration runner in `src/db/client.ts`, and add `wipeAllTables()` for sign out cleanup, satisfies **AC-1**, **AC-2**, **AC-8**.
3. Implement Cloud Functions v2 household membership callables (`createHousehold`, `joinHouseholdByCode`, `rotateInviteCode`, `removeMember`) and mirrored household DTOs in `functions/src/household/`, satisfies **AC-9**.
4. Author `firestore.rules` (delegating to the `firestore-rules-author` subagent) plus `firestore.indexes.json` and wire both into `firebase.json` for Local Emulator Suite verification, satisfies **AC-10**.
5. Build typed local repositories (`households`, `members`, `categories`, `budgets`, `loans`, `transactions`, `receipts`) with atomic `sync_outbox` enqueueing and dynamic SQLite period and loan rollup queries (`budgetResetDay` local calendar windowing), satisfies **AC-2**, **AC-7**.
6. Build `src/features/sync/` (`zod` payload schemas, coalescing parent first `WriteBatch` outbox push, `failed` poison pill isolation, exponential backoff, full join bootstrap, `onSnapshot` listeners, `AppState` resume pull, and `useSyncStore`), satisfies **AC-3**, **AC-4**, **AC-5**, **AC-6**.
7. Write and run Jest plus Firebase Emulator integration tests covering schema migrations, atomic outbox writes, LWW conflict resolution, `budgetResetDay` period queries, sign out wipe, Cloud Functions callables, and Firestore Security Rules, satisfies **AC-1**, **AC-2**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**, **AC-9**, **AC-10**.

## Consequences

**Positive**:
- Sub 5 second capture never waits on cellular latency because every screen reads and writes local SQLite only.
- Dynamic SQLite queries eliminate counter drift when offline family transactions arrive out of order or when an admin changes `budgetResetDay`.
- Cloud Functions callables plus `users/{uid}` and `invites/{code}` lookup docs keep tenant isolation strict and allow zero household enumeration.
- Pure JS `uuid` and `zod` plus `AppState` recovery avoid adding native modules that would force an immediate EAS dev client rebuild.

**Negative / tradeoffs**:
- Every entity change requires keeping Drizzle `src/db/schema.ts`, `zod` sync schemas, and `firestore.rules` aligned by hand.
- Last write wins per whole record means two simultaneous offline edits to different fields on the same record (for example editing both a note and an amount on the same transaction) keep only the newer version.
- Disabling `@react-native-firebase/firestore` disk persistence means initial join bootstrap requires active network connectivity once to populate SQLite.

**Neutral**:
- `0001-stack-architecture` referenced `apps/mobile`, whereas the actual scaffold lives at repo root `src/` (already reflected in `AGENTS.md`); all paths in this spec follow `src/` and `functions/`.
- Production passwordless Sign In screens are deferred to Feature 5 (`Authentication & household onboarding`), so emulator tests exercise Feature 3 callables and sync directly with Firebase Auth test tokens.

## Follow-up

- [ ] When running `/develop` on Build task 4, delegate `firestore.rules` authoring to the `firestore-rules-author` subagent rather than writing rules directly.
- [ ] Feature 5 (`Authentication & household onboarding`) will wire UI forms directly to `createHousehold`, `joinHouseholdByCode`, and `syncEngine.bootstrap()` defined here.
- [ ] Feature 12 (`Receipt cloud storage & bill reminders`) will populate `receipts.storagePath` and sync compressed thumbnails without modifying the core `receipts` table schema.
