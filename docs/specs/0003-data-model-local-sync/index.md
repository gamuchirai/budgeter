# 0003. Data model and local sync

**Date**: 2026-12-07
**Status**: In Progress

## Summary

Hearth stores all household money records on your phone in a local SQLite database so logging expenses stays fast and works without a connection. Every local save writes both the record and a matching outbox entry together, then syncs quietly with Firebase Firestore across family devices using last write wins conflict rules and soft delete timestamps. Sensitive receipt text and local photo paths stay only on the device that scanned them, while atomic client side Firestore transactions and Firestore Security Rules keep every family isolated to its own household on the free Firebase Spark plan.

## Rationale

Reasoning, rejected options, and full design context live in [rationale.md](rationale.md).

## Requirements

**User stories**:
- As a household member, I want every expense, income, budget, loan, and receipt change saved immediately to local storage and queued for sync so my phone responds instantly even when offline.
- As a family member sharing a household across devices, I want remote edits and removals from other members to merge reliably without drifting budget totals, leaking data between accounts, or exposing records to other families.

**Acceptance criteria**:
- **AC-1**: Drizzle SQLite schema (`src/db/schema.ts`) and bundled `.sql` migrations (`drizzle/`) define all 7 synced domain tables (`households`, `members`, `categories`, `budgets`, `loans`, `transactions`, `receipts`) plus 2 local only tables (`sync_outbox`, `sync_state`) using client generated UUIDv4 primary keys (and deterministic `${householdId}_${categoryId}_${monthKey}` IDs for `budgets`), integer minor units (`*_cents`), epoch millisecond timestamps, Drizzle `{ mode: 'boolean' }` flags, `deletedAtMs` soft delete columns, partial unique indexes (`WHERE deletedAtMs IS NULL`) on `members.userId`, `receipts.transactionId`, `categories(householdId, kind, name)`, and `budgets(householdId, categoryId, monthKey)`, and composite query indexes on `transactions`.
- **AC-2**: `src/db/client.ts` exports async `initializeDatabase()` (enabling SQLite WAL mode and running bundled Drizzle migrations) plus typed feature repositories (`households`, `members`, `categories`, `budgets`, `loans`, `transactions`, `receipts`) returning discriminated `Result<T, StorageError>` values that enforce local admin and self checks, validate `households.budgetResetDay` as an integer in `1..31` (`VALIDATION_ERROR` outside that range), couple `receipts` writes with `transactions.hasReceipt`, and commit each create, edit, or soft delete together with a `sync_outbox` row inside one atomic SQLite transaction.
- **AC-3**: `ensureFirestoreReady()` resolves `@react-native-firebase/firestore` with built in disk persistence disabled (`persistence: false`) before any cloud operation so SQLite plus `sync_outbox` remains the sole offline cache, while pure JS UUIDv4 generation (`src/lib/uuid.ts`) and `zod` runtime schemas validate outgoing mutations (native JSON booleans, numeric bounds, and `ReceiptLineItemDto[]`) and incoming Firestore documents without needing a native dev client rebuild. An invalid incoming document from bootstrap, cursor pull, or snapshot listener returns `VALIDATION_ERROR` to its ingestion path, surfaces `syncStatus: 'error'`, and is never silently merged.
- **AC-4**: Outbox push recovers any stale `in_flight` rows to `pending` on startup, coalesces pending mutations per entity at flush time, claims rows by exact `sync_outbox.id`, flushes in parent before child order via Firestore `WriteBatch` (chunked at 500 operations) using partial `.update()` payloads on `households` and `members`, writing soft deletes as `deletedAtMs` updates (never `batch.delete()`), stamping `lastOutboxId` (`sync_outbox.id`) and `serverUpdatedAt` (`FieldValue.serverTimestamp()`), stripping local only receipt fields (`localImageUri`, `ocrRawText`), and exposing `syncStatus` (`'idle' | 'syncing' | 'offline' | 'paused_auth' | 'error'`), `pendingCount`, `failedCount`, and `lastSyncedAtMs` via `useSyncStore`.
- **AC-5**: Sync pull downloads full household history (including soft deleted parent tombstones) during join bootstrap (`bootstrapComplete = 1`), runs foreground Firestore `onSnapshot` listeners (direct document listener on `households/{householdId}` plus collection listeners) alongside `AppState` resume and reconnect recovery (pulling before pushing outbox writes), queries per collection cursors (`key = 'cursor:<collection>'`) with `serverUpdatedAt >= cursorMs`, resolves conflicts via last write wins on `updatedAtMs` (discarding obsolete pending local outbox items that lose LWW), preserves local `localImageUri` and `ocrRawText` when merging remote receipt updates, and triggers `wipeLocalData()` if `users/{uid}` is removed. If an incoming document fails its `zod` schema, the collection pull stops with visible `syncStatus: 'error'` and `VALIDATION_ERROR`; its cursor does not advance past that document, and retry does not silently skip it.
- **AC-6**: If a `WriteBatch` fails with a non retryable error (`permission-denied`, `invalid-argument`, `failed-precondition`, `not-found`), the flush engine falls back to per row writes in that chunk to isolate only the offending `sync_outbox` row as `failed` (withholding any queued child whose parent is `failed`) so healthy rows still flush; `unauthenticated` pauses sync as `'paused_auth'` without marking rows `failed`; transient network or `unavailable` / `aborted` / `deadline-exceeded` / `resource-exhausted` errors retry with capped exponential backoff (`2000ms` up to `300000ms`).
- **AC-7**: Dynamic SQLite read queries compute period budget spent (`type = 'expense'` over active categories `categories.deletedAtMs IS NULL`), household and per member spent totals (`type IN ('expense', 'loan_payment')`, retaining historical transactions of removed members), period income totals (`type = 'income'`), and **all time** loan remaining principal (`max(0, originalPrincipalCents - sum(all active loan_payment))`) from active `transactions`, using half open local calendar `[startMs, endMs)` bounds derived from `{ year, month, day }` in the device time zone and `households.budgetResetDay` (`1..31`) mapped to the period start month (`YYYY-MM`). For each boundary month, use `min(budgetResetDay, daysInMonth)` at local midnight, or the first valid instant on that date (or the next existing local date if the whole date is skipped), so short months clamp to their last day and the configured day resumes in later months. Store no rollup counters; changing the household reset day may reclassify historical transactions and update historical period totals.
- **AC-8**: Signing out or switching accounts runs fenced `wipeLocalData()`, detaching `onSnapshot` listeners, awaiting any active flush or pull epoch, atomically truncating all 9 SQLite tables, and resetting `sync_state` and `useSyncStore` before loading another user so financial records never leak across accounts on a shared device.
- **AC-9**: Client side Firestore transactions (`src/features/auth/household-tx.ts` via `@react-native-firebase/firestore` `runTransaction`) implement authenticated `createHousehold` (validating integer `budgetResetDay` in `1..31`, seeding the 11 prototype default `categories`, creating the `admin` member, generating a 6 character CSPRNG `inviteCode` from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, and writing `users/{uid}` plus `invites/{code}`), `joinHouseholdByCode` (normalizing uppercase codes and updating `invites/{code}.updatedAtMs` to prove possession), `rotateInviteCode` (atomically deleting `invites/{oldCode}`), and `removeMember` (deleting `users/{targetUid}` and allowing self removal when another active `admin` remains verified inside the transaction), stamping `serverUpdatedAt: serverTimestamp()` and `lastOutboxId: null` on every written document so the app runs on the free Firebase Spark plan without Cloud Functions.
- **AC-10**: Firestore Security Rules (`firestore.rules`, wired into `firebase.json` for Local Emulator Suite) allow owner only `get`, transactional `create` (with `getAfter` active member proof), and `delete` (owner or admin with `getAfter` soft deleted member proof) on `users/{uid}` (denying `list` and `update`), allow authenticated non rate limited `get`, admin `create`/`delete`, and active join `update` on `invites/{code}` (denying `list`), enforce monotonic `joinRateLimits/{uid}` throttling, restrict every `households/{householdId}` subcollection read and write to active members matching `users/{uid}` using only cached `users/{uid}` and `members/{memberId}` lookups (respecting Firestore's 20 lookup `WriteBatch` cap), validate household `budgetResetDay` as an integer in `1..31`, enforce `admin` only updates on household settings and invite code rotation, allow idempotent retry equality (`updatedAtMs == resource.data.updatedAtMs && lastOutboxId == resource.data.lastOutboxId`), block restoring soft deleted docs (`resource.data.deletedAtMs == null`), require `createdByMemberId == callerMemberId` on transaction create, reject `localImageUri` and `ocrRawText` keys, cap `lineItemsJson` at `32768` bytes, and pair with an initialized `firestore.indexes.json`.

## Decision

**Chosen option**: Option 1: Transactional SQLite outbox with Firestore subcollections and atomic client transactions

We will use SQLite (`expo-sqlite` plus Drizzle ORM) as the single local UI read and write store with Firestore disk persistence disabled, syncing typed records through an atomic `sync_outbox` queue to household scoped Firestore subcollections guarded by atomic client side Firestore transactions and Firestore Security Rules.

## Feature design

**Data model sketch**:

*Synced domain tables (stored in SQLite with Drizzle `{ mode: 'boolean' }` and mirrored as JSON in `households/{householdId}/...`, stripping `receipts` local only columns on push)*:

| Table | PK | Foreign keys | Key columns & constraints |
|---|---|---|---|
| `households` | `id` (`text`, UUIDv4) | None (root tenant) | `name` (`text` req, `1..60`), `baseCurrency` (`text` req, 3 uppercase ISO letters), `budgetResetDay` (`integer` req, `1..31`), `inviteCode` (`text` req, 6 chars), `inviteCodeUpdatedAtMs` (`integer` req), `createdAtMs`, `updatedAtMs`, `deletedAtMs` (`integer` null) |
| `members` | `id` (`text`, UUIDv4) | `householdId` -> `households.id` | `userId` (`text` req, Firebase UID), `displayName` (`text` req, `1..60`), `avatarColor` (`text` req, `#RRGGBB`), `role` (`'admin' \| 'member'`), `alert80PctEnabled` (bool, default `true`), `billDueAlertsEnabled` (bool, default `true`), `createdAtMs`, `updatedAtMs`, `deletedAtMs`; partial unique `(userId)` where `deletedAtMs IS NULL` |
| `categories` | `id` (`text`, UUIDv4) | `householdId` -> `households.id` | `name` (`text` req, `1..40`), `kind` (`'expense' \| 'income'`), `icon` (`text` req emoji), `colorToken` (`text` req), `isDefault` (bool, default `false`), `sortOrder` (`integer` req), `createdAtMs`, `updatedAtMs`, `deletedAtMs`; partial unique `(householdId, kind, name)` where `deletedAtMs IS NULL` |
| `budgets` | `id` (`text`, `${householdId}_${categoryId}_${monthKey}`) | `householdId` -> `households.id`, `categoryId` -> `categories.id` | `monthKey` (`text` req, `'YYYY-MM'`), `limitCents` (`integer` req, `> 0`), `createdAtMs`, `updatedAtMs`, `deletedAtMs`; partial unique `(householdId, categoryId, monthKey)` where `deletedAtMs IS NULL` |
| `loans` | `id` (`text`, UUIDv4) | `householdId` -> `households.id` | `name` (`text` req, `1..60`), `lender` (`text` null), `icon` (`text` req emoji, default `'💳'`), `originalPrincipalCents` (`integer` req, `> 0`), `interestRateBps` (`integer` null, `>= 0`), `minimumPaymentCents` (`integer` null, `> 0`), `dueDayOfMonth` (`integer` req, `1..31`), `reminderDismissedMonth` (`text` null, `'YYYY-MM'`), `createdAtMs`, `updatedAtMs`, `deletedAtMs` |
| `transactions` | `id` (`text`, UUIDv4) | `householdId` -> `households.id`, `memberId` -> `members.id`, `createdByMemberId` -> `members.id`, `categoryId` -> `categories.id` (null), `loanId` -> `loans.id` (null) | `type` (`'expense' \| 'income' \| 'loan_payment'`), `amountCents` (`integer` req, `> 0`), `title` (`text` req, `1..120`), `note` (`text` null), `occurredAtMs` (`integer` req), `hasReceipt` (bool, default `false`), `createdAtMs`, `updatedAtMs`, `deletedAtMs`; indexes `(householdId, occurredAtMs)`, `(householdId, categoryId, occurredAtMs)`, `(loanId)` |
| `receipts` | `id` (`text`, UUIDv4) | `householdId` -> `households.id`, `transactionId` -> `transactions.id` | Synced: `merchant` (`text` req), `purchasedAtMs` (`integer` null), `currencyCode` (`text` req), `totalCents` (`integer` req, `>= 0`), `taxCents` (`integer` null, `>= 0`), `lineItemsJson` (`text` req JSON array of `ReceiptLineItemDto`, max `32768` bytes), `storagePath` (`text` null), `createdAtMs`, `updatedAtMs`, `deletedAtMs`. Local only: `localImageUri` (`text` null), `ocrRawText` (`text` null). Partial unique `(transactionId)` where `deletedAtMs IS NULL` |

*Default category seed list (created deterministically in `createHousehold`, `isDefault = true`)*:
- Expense (`kind: 'expense'`): `Groceries` (`🛒`, `#34A853`), `Dining` (`🍽️`, `#F26D5B`), `Utilities` (`💡`, `#F5A623`), `Transport` (`🚗`, `#3B82F6`), `Kids` (`🧸`, `#EC4899`), `Home` (`🏠`, `#6366F1`), `Subscriptions` (`📺`, `#8B5CF6`), `sortOrder` `0..6`.
- Income (`kind: 'income'`): `Salary` (`💼`, `#10B981`), `Freelance` (`💻`, `#0EA5E9`), `Bonus` (`🎁`, `#8B5CF6`), `Refund` (`↩️`, `#64748B`), `sortOrder` `0..3`.

*Local only sync tables (SQLite only, never pushed to Firestore)*:
- `sync_outbox`: `id` (`text` PK, UUIDv4 idempotency key), `entityType` (`'household' | 'member' | 'category' | 'budget' | 'loan' | 'transaction' | 'receipt'`), `entityId` (`text` req), `householdId` (`text` req), `op` (`'upsert' | 'delete'`), `payloadJson` (`text` req), `clientUpdatedAtMs` (`integer` req), `attempts` (`integer` default `0`), `status` (`'pending' | 'in_flight' | 'failed'`), `lastError` (`text` null), `nextRetryAtMs` (`integer` null), `createdAtMs` (`integer` req). Index on `(status, nextRetryAtMs, createdAtMs)`.
- `sync_state`: `key` (`text` PK: `'bootstrap'` or `'cursor:members' | 'cursor:categories' | 'cursor:budgets' | 'cursor:loans' | 'cursor:transactions' | 'cursor:receipts'`), `cursorMs` (`integer` default `0`), `lastSyncedAtMs` (`integer` null), `bootstrapComplete` (bool, default `false`), `schemaVersion` (`integer` default `1`).

*Firestore hierarchy*:
- `users/{userId}`: `{ householdId, memberId, updatedAtMs }` (client transactional `create`/`delete` via `getAfter` rules; owner only `get`, `list` and `update` denied)
- `invites/{inviteCode}`: `{ householdId, createdByUserId, updatedAtMs }` (client transactional `create`/`update`/`delete`; authenticated non rate limited `get`, `list` denied)
- `households/{householdId}` plus subcollections `members/{id}`, `categories/{id}`, `budgets/{id}`, `loans/{id}`, `transactions/{id}`, `receipts/{id}` (every synced doc also carries `serverUpdatedAt` and `lastOutboxId: string | null`)

**State transitions**:
- `sync_outbox.status`: `pending` -> `in_flight` (recovered back to `pending` on startup if left stale after a crash) -> deleted by exact `sync_outbox.id` on Firestore batch ack (or deleted during pull if a remote LWW winner supersedes it); OR `pending` with `attempts + 1` and `nextRetryAtMs` on transient error; OR `failed` after per row isolation on non retryable errors (`permission-denied`, `invalid-argument`, `failed-precondition`, `not-found`).
- `useSyncStore.syncStatus`: `'idle' | 'syncing' | 'offline' | 'paused_auth' | 'error'`.
- Sync lifecycle: `unauthenticated` -> `bootstrapping` (`bootstrapComplete = false`, parent before child full pull including tombstones) -> `live` (`bootstrapComplete = true`, direct doc listener on `households/{householdId}` + 6 collection `onSnapshot` listeners + `AppState` resume pull before flush) -> `wiped` (fenced listener detach + epoch drain + all 9 tables truncated).

**API surface**:

| Surface | Type | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `createHousehold` | Client Firestore transaction | `name`, `baseCurrency`, `budgetResetDay` (integer `1..31`), `displayName`, `avatarColor` | `Result<{ householdId, memberId, inviteCode }, AuthError>` | Firebase Auth `currentUser` | `unauthenticated`, `already_exists`, `invalid_argument` |
| `joinHouseholdByCode` | Client Firestore transaction | `inviteCode` (normalized 6 chars), `displayName`, `avatarColor` | `Result<{ householdId, memberId }, AuthError>` | Firebase Auth `currentUser` | `unauthenticated`, `not_found`, `already_exists`, `rate_limited`, `invalid_argument` |
| `rotateInviteCode` | Client Firestore transaction | `householdId` | `Result<{ inviteCode, inviteCodeUpdatedAtMs }, AuthError>` | Auth + household `admin` | `permission_denied`, `not_found` |
| `removeMember` | Client Firestore transaction | `householdId`, `memberId` | `Result<{ removedMemberId }, AuthError>` | Auth + household `admin` (self allowed if another active admin exists) | `permission_denied`, `failed_precondition`, `not_found` |
| `initializeDatabase()` + `wipeLocalData()` (`src/db/client.ts`) | Async lifecycle helpers | None | `Result<void, StorageError>` | Local app lifecycle | `MIGRATION_ERROR`, `SQLITE_ERROR` |
| `ensureFirestoreReady()` (`src/lib/firebase.ts`) | Async Firestore init | None | `FirebaseFirestoreTypes.Module` | Local app lifecycle | `FIRESTORE_INIT_ERROR` |
| Local repositories (`src/features/*/repository.ts`) | Typed TypeScript functions | Typed domain input (`*_cents`, UUIDs, local `Date`) | `Result<T, StorageError>` | Local role and self checks | `VALIDATION_ERROR`, `FORBIDDEN`, `CONSTRAINT_ERROR`, `NOT_FOUND`, `SQLITE_ERROR` |
| Rollup queries (`src/features/*/queries.ts`) | Typed SQLite reads | `householdId`, `referenceDate: { year, month, day }`, `budgetResetDay` | Category budget progress, period income and spent totals, per member totals, all time remaining loan principal | Active local household | `SQLITE_ERROR` |
| `syncEngine` + `useSyncStore` (`src/features/sync/`) | Sync service + Zustand | `householdId`, `memberId` | `pullAndFlush()`, `bootstrap()`, `startListeners()`, fenced `wipeLocalData()`, reactive `{ syncStatus, pendingCount, failedCount, lastSyncedAtMs }` | Active Firebase Auth user | `NETWORK_UNAVAILABLE`, `PERMISSION_DENIED`, `UNAUTHENTICATED`, `VALIDATION_ERROR` |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| `createHousehold` / `rotateInviteCode` | `inviteCode` (6 chars) | Client CSPRNG (`crypto.getRandomValues` over `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, checked for non existence via `tx.get(invites/{candidate})`) |
| `createHousehold` / `joinHouseholdByCode` | `userId` | Authenticated `currentUser.uid` enforced by `firestore.rules` |
| `createHousehold` | Default `categories` rows | Deterministic 11 item seed list inside `createHousehold` |
| Membership transaction writes | `serverUpdatedAt` and `lastOutboxId` | `serverTimestamp()` and `null` |
| Local repository `create*` / `update*` | `id` and `sync_outbox.id` | Client pure JS UUIDv4 (`src/lib/uuid.ts`), or `${householdId}_${categoryId}_${monthKey}` for `budgets` |
| Local repository `create*` / `update*` / `softDelete*` | `updatedAtMs` | `Math.max(Date.now(), existingUpdatedAtMs + 1)` so rapid local edits always advance |
| Outbox push (`WriteBatch`) | `serverUpdatedAt` and `lastOutboxId` | `FieldValue.serverTimestamp()` and `sync_outbox.id` |
| Outbox retry scheduler | `nextRetryAtMs` | `Date.now() + Math.min(300000, 2000 * (2 ** attempts))` |
| Budget period window helper | `[startMs, endMs)` and `budgets.monthKey` | Half open calendar bounds in the device time zone at `min(budgetResetDay, daysInMonth)` for each boundary month, using the first valid instant on that date (or the next existing local date if the whole date is skipped), stepping back one month when the reference day is before that month's effective boundary, mapped to the period start month `'YYYY-MM'` |
| Category progress query | `spentCents` | `SUM(transactions.amountCents)` for `type = 'expense'`, `categoryId`, `deletedAtMs IS NULL` inside `[startMs, endMs)`, restricted to active `categories.deletedAtMs IS NULL` |
| Household & member spent totals | `periodSpentCents`, `memberSpentCents` | `SUM(transactions.amountCents)` for `type IN ('expense', 'loan_payment')` and `deletedAtMs IS NULL` inside `[startMs, endMs)` (includes historical rows of removed members) |
| Loan payoff query | `remainingPrincipalCents` | `max(0, loans.originalPrincipalCents - SUM(transactions.amountCents))` across **all time** where `type = 'loan_payment'`, `loanId`, `deletedAtMs IS NULL` |
| `sync_outbox` + `sync_state` | `syncStatus`, `pendingCount`, `failedCount`, `lastSyncedAtMs` | Derived reactively in `useSyncStore` from `sync_outbox` counts and `sync_state` |

**Key invariants**:
- All monetary values are integer minor units (`*_cents`, `amountCents > 0`, `limitCents > 0`, `originalPrincipalCents > 0`, `receipts.totalCents >= 0`, `receipts.taxCents >= 0`, `loans.interestRateBps >= 0`, `loans.minimumPaymentCents > 0`) with zero floating point currency math.
- `households.budgetResetDay` is an integer from `1` through `31`; each month boundary uses the lesser of the configured day and the month's final calendar day, then resumes the configured day in the next month.
- Period calculations use each device's local time zone because `households` stores no time zone. Members in different time zones may see different active periods near a boundary. Inclusive range labels use local calendar date arithmetic, not subtraction of a fixed millisecond duration.
- No SQLite range `CHECK` constraint is added for `budgetResetDay`; local household repository validation, outgoing and incoming `zod` schemas, callable validation, and Firestore rules enforce the `1..31` range.
- `transactions.type === 'loan_payment'` requires a non null `loanId` and null `categoryId`; `'expense'` and `'income'` require a non null `categoryId` and null `loanId`.
- `transactions.hasReceipt` updates atomically inside the same SQLite transaction whenever a linked `receipts` row is created or soft deleted.
- SQLite runs with `PRAGMA journal_mode = WAL` and `PRAGMA foreign_keys = OFF` (enforcing referential invariants in TypeScript repositories so unordered real time `onSnapshot` deliveries never crash on transient parent/child arrival order).
- `receipts.localImageUri` and `receipts.ocrRawText` never appear in Firestore payloads (`sync_outbox` strips them before upload, and remote merges preserve existing local values).
- `households` and `members` outbox pushes use partial `.update()` payloads covering only client editable fields so `inviteCode` and `role` never collide with membership transaction writes.
- A single active sync lock runs pull before outbox flush on resume/reconnect, flushes parents before children (`households` -> `members` -> `categories` -> `budgets` and `loans` -> `transactions` -> `receipts`), and fences `wipeLocalData()` until active sync work drains.

**Security model**:
- Household tenant boundary is `users/{userId}.householdId` plus an active (`deletedAtMs == null`) doc in `households/{householdId}/members/{memberId}` matching `request.auth.uid`.
- Clients have owner only `get` (no `list`, no `update`) on `users/{uid}` and `get` only (no `list`) on `invites/{code}`; all tenant assignment (`createHousehold`, `joinHouseholdByCode`), `inviteCode` rotation, and member removal run inside atomic client `runTransaction` calls guarded by `getAfter()` and `existsAfter()` checks in `firestore.rules`.
- Firestore Security Rules validate membership using only cached `users/{uid}` and `members/{memberId}` lookups (no per row FK `exists()` checks, staying under Firestore's 20 lookup `WriteBatch` ceiling).
- Only `admin` members can update household `name`, `baseCurrency`, or `budgetResetDay`. Any active member can write `categories`, `budgets`, `loans`, `transactions` (requiring `createdByMemberId == callerMemberId` on create), `receipts` (rejecting `localImageUri`/`ocrRawText` keys and capping `lineItemsJson` at `32768` bytes), and update only their own `displayName`, `avatarColor`, `alert80PctEnabled`, and `billDueAlertsEnabled`.
- Updates require `request.resource.data.updatedAtMs > resource.data.updatedAtMs` OR idempotent retry equality (`updatedAtMs == resource.data.updatedAtMs && lastOutboxId == resource.data.lastOutboxId`), and block restoring soft deleted docs (`resource.data.deletedAtMs == null`).
- Regulated or sensitive personal finance data (`transactions`, `receipts`, `ocrRawText`) is private per household, never logged in plain text on error paths, and `ocrRawText` plus `localImageUri` never leave the device.

**Critical test scenarios**:
- Happy path: creating an expense offline writes both `transactions` and `sync_outbox` atomically, updates SQLite budget spent and safe to spend immediately, and flushes to Firestore via `WriteBatch` once online where a second member receives it via `onSnapshot`, verifies **AC-1**, **AC-2**, **AC-4**, **AC-5**, **AC-7**.
- Conflict, outbox poison pill, and clock edge case: two offline edits to the same budget merge deterministically by `budgets` composite ID and higher `updatedAtMs`, an obsolete pending outbox item is discarded when pull wins LWW, local `localImageUri` and `ocrRawText` survive a remote receipt update, an idempotent retry of the same `lastOutboxId` passes security rules, and one `permission-denied` row inside a mixed batch isolates as `failed` via per row fallback without blocking valid queued transactions, verifies **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-10**.
- Period math and tenant isolation: `budgetResetDay = 25` assigns Nov 26 to `[Nov 25, Dec 25)` (`monthKey = '2026-11'`); reset day `31` makes the January 31 boundary end at February 28 or 29, then the February boundary end at March 31. Reset days `29` and `30` clamp correctly in February, and values outside `1..31` are rejected by the client transaction, sync schemas, repository, and Firestore rules. Loan remaining principal sums all time `loan_payment` rows while period `spent` includes `loan_payment`, fenced `wipeLocalData()` drains active sync and wipes all 9 tables, non members get `permission-denied`, `removeMember` deletes `users/{targetUid}`, and invalid invite codes fail without leaking household IDs, verifies **AC-7**, **AC-8**, **AC-9**, **AC-10**.
- Invalid remote period setting: A household document with `budgetResetDay` outside `1..31` fails incoming schema validation, leaves the collection cursor unchanged, and exposes `VALIDATION_ERROR` in sync status; a retry does not advance past the invalid document, verifies **AC-3**, **AC-5**.

## Build plan

1. Install pure JS `zod` in root `package.json`, add `src/lib/uuid.ts` and `src/lib/result.ts`, and add `ensureFirestoreReady()` configuring `@react-native-firebase/firestore` with `persistence: false`, satisfies **AC-3**.
2. Author Drizzle SQLite schema (`src/db/schema.ts`), generate bundled `.sql` migrations (`drizzle/`), wire async `initializeDatabase()` (WAL mode + `migrate()`) in `src/db/client.ts`, and implement fenced `wipeLocalData()` cleanup across all 9 tables, satisfies **AC-1**, **AC-2**, **AC-8**.
3. Implement Cloud Functions v2 household membership callables (`createHousehold`, `joinHouseholdByCode`, `rotateInviteCode`, `removeMember`) with `budgetResetDay` validation in `1..31`, `serverUpdatedAt` stamping, `invites/{code}` cleanup, `users/{uid}` cleanup, and mirrored household DTOs in `functions/src/household/`, satisfies **AC-9**.
4. Author `firestore.rules` (delegating to the `firestore-rules-author` subagent) with household reset day validation in `1..31`, plus empty `firestore.indexes.json`, and wire both into `firebase.json` for Local Emulator Suite verification, satisfies **AC-10**.
5. Build typed local repositories (`households`, `members`, `categories`, `budgets`, `loans`, `transactions`, `receipts`) with atomic `sync_outbox` enqueueing, `hasReceipt` coupling, local role checks, `budgetResetDay` validation in `1..31`, and dynamic SQLite period bounds that clamp each month to `min(budgetResetDay, daysInMonth)`, plus all time loan rollup queries, satisfies **AC-2**, **AC-7**.
6. Build `src/features/sync/` (`zod` payload schemas, startup `in_flight` recovery, coalescing parent first `WriteBatch` push with partial `.update()` for `households`/`members`, per row poison pill fallback, exponential backoff, full join bootstrap, per collection `sync_state` cursors, `onSnapshot` listeners, `AppState` pull before push, `users/{uid}` eviction wipe, and `useSyncStore`), satisfies **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-8**.
7. Write and run Jest plus Firebase Emulator integration tests covering schema migrations, atomic outbox writes, per row poison pill isolation, LWW conflict resolution, reset days `29..31` across short and leap months, device local calendar boundaries and inclusive date labels across daylight saving, rejection outside `1..31` in the period helper, repository, callable, sync schemas, and Firestore Security Rules, invalid remote document cursor retention, loan queries, fenced sign out wipe, and household callables, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**, **AC-9**, **AC-10**.

8. Replace the Cloud Functions household callables (step 3) with client side Firestore `runTransaction` helpers (`src/features/auth/household-tx.ts`) and updated `getAfter()` / `existsAfter()` rules in `firestore.rules` so the app runs on the free Firebase Spark plan, satisfies **AC-9**, **AC-10**.

## Consequences

**Positive**:
- Sub 5 second capture never waits on cellular latency because every screen reads and writes local SQLite only.
- Dynamic SQLite queries eliminate counter drift when offline family transactions arrive out of order or when an admin changes `budgetResetDay`.
- Atomic client transactions plus `users/{uid}` and `invites/{code}` lookup docs keep tenant isolation strict on the free Spark plan with zero Cloud Functions or household enumeration.
- Pure JS `uuid` and `zod` plus `AppState` recovery avoid adding native modules that would force an immediate EAS dev client rebuild.

**Negative / tradeoffs**:
- Every entity change requires keeping Drizzle `src/db/schema.ts`, `zod` sync schemas, and `firestore.rules` aligned by hand.
- Last write wins per whole record means two simultaneous offline edits to different fields on the same record (for example editing both a note and an amount on the same transaction) keep only the newer version.
- Disabling `@react-native-firebase/firestore` disk persistence means initial join bootstrap requires active network connectivity once to populate SQLite.

**Neutral**:
- `0001-stack-architecture` referenced `apps/mobile`, whereas the actual scaffold lives at repo root `src/` (already reflected in `AGENTS.md`); all paths in this spec follow `src/` and `functions/`.
- Production passwordless Sign In screens are deferred to Feature 5 (`Authentication & household onboarding`), so emulator tests exercise Feature 3 membership transactions and sync directly with Firebase Auth test tokens.

## Follow-up

- [ ] When running `/develop` on Build task 4, delegate `firestore.rules` authoring to the `firestore-rules-author` subagent rather than writing rules directly.
- [ ] Feature 5 (`Authentication & household onboarding`) will wire UI forms directly to `createHousehold`, `joinHouseholdByCode`, and `syncEngine.bootstrap()` defined here.
- [ ] Feature 12 (`Receipt cloud storage & bill reminders`) will populate `receipts.storagePath` and sync compressed thumbnails without modifying the core `receipts` table schema.
