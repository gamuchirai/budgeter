# 0003. Data model and local sync · Rationale

## Context

Hearth needs every family member to log expenses, check monthly category budgets, and track loan payoffs offline in under 5 seconds while keeping shared records synchronized across multiple phones. Spec `0001` chose `expo-sqlite` with Drizzle ORM for local persistence and Firebase Firestore plus Cloud Functions v2 for cloud sync and serverless validation, while `src/db/schema.ts` is still an empty placeholder waiting on this design.

Four technical forces shape this decision:
1. Offline speed and relational queries: `Home`, `Budgets`, `Loans`, and `Activity` need filtered sums, search, and payoff math that Firestore cannot join natively without network latency or complex denormalized counters.
2. Dual cache hazard: `@react-native-firebase/firestore` ships its own built in offline disk cache by default, which can conflict with a custom SQLite outbox by returning stale cached reads or replaying mutations out of sync with local state.
3. Multi member family conflicts and privacy: two parents can edit budgets or log receipts while offline at the same time, and local camera image paths (`localImageUri`) plus raw OCR text (`ocrRawText`, which may contain card digits or phone numbers before redaction) must never sync to shared cloud storage.
4. Tenant isolation without native rebuilds: household invites must resolve a 6 character code safely without letting unjoined users query other families, and adding new native Expo modules right now would force a full EAS development client rebuild.

## Options considered

### Option 1: Transactional SQLite outbox with Firestore subcollections and callable membership gate

Keep `expo-sqlite` plus Drizzle ORM as the single local UI read and write source with Firestore disk persistence disabled, enqueue every local write atomically into `sync_outbox`, sync to household scoped Firestore subcollections (`households/{householdId}/...`) using UUIDv4 primary keys (and deterministic composite IDs for `budgets`), `updatedAtMs` last write wins, `deletedAtMs` soft deletes, and per collection `serverUpdatedAt` pull cursors, and lock down household creation and invite joining behind Cloud Functions v2 callables and Firestore Security Rules.

**Pros**:
- Guarantees local UI state and pending cloud writes never diverge because domain rows and `sync_outbox` rows commit in one SQLite transaction.
- Zero local to remote ID remapping and zero dual cache bugs between SQLite and Firestore.
- Dynamic SQLite queries over `transactions` keep budget spent, safe to spend, and loan remaining principal exact regardless of offline arrival order or `budgetResetDay` changes.

**Cons**:
- Requires maintaining schema parity across Drizzle SQLite tables, `zod` sync validators, and `firestore.rules`.
- Whole record last write wins can overwrite a concurrent offline field edit if two members modify the exact same record simultaneously.

### Option 2: Firestore built in offline persistence as primary store with SQLite read mirror

Keep `@react-native-firebase/firestore` offline persistence enabled as the primary write queue and mirror incoming snapshots into SQLite tables purely for local SQL queries.

**Pros**:
- Eliminates writing and maintaining a custom `sync_outbox` table, retry backoff loop, and coalescing logic.
- Native Firestore SDK handles offline queueing and reconnect flushing automatically.

**Cons**:
- Duplicates every household record across two on device stores (Firestore LevelDB cache plus SQLite) and introduces race conditions when SQLite tries to track pending local writes against Firestore's private cache.
- Prevents fine grained poison pill isolation, per entity coalescing, and clean stripping of local only receipt fields inside one visible queue.

### Option 3: Local SQLite only with periodic full JSON snapshot sync or server managed Postgres

Store household state in SQLite and sync via whole document blobs or introduce a third party SQLite sync service alongside Firebase.

**Pros**:
- Whole blob or managed sync engine reduces custom outbox batching code on the client.

**Cons**:
- Whole snapshot blobs cannot merge concurrent edits across two family members without clobbering unrelated transactions.
- Adding a separate SQL sync vendor conflicts with the Firebase backend already scaffolded in `0001` and increases operational cost.

## Rationale

Option 1 fits Hearth's offline speed requirement, existing Firebase plus Drizzle stack, and family security needs cleanly. Disabling Firestore's internal disk persistence removes the hidden second cache so SQLite is the unambiguous source of truth for every UI slice. Using client generated UUIDv4 primary keys (paired with deterministic `${householdId}_${categoryId}_${monthKey}` IDs on `budgets` so concurrent offline budget creation merges cleanly) means offline records link immediately and push idempotently via `lastOutboxId` without rewriting foreign keys after network recovery.

Four subtle design choices prevent common multi device sync bugs. First, pairing `updatedAtMs` (for last write wins conflict checks, plus idempotent retry equality on `lastOutboxId`) with per collection `serverUpdatedAt` cursors (`>=` plus LWW dedup) ensures neither a behind device clock nor cross collection timing differences miss remote edits. Second, keeping SQLite `foreign_keys = OFF` and flushing `households` and `members` via partial `.update()` payloads avoids unordered `onSnapshot` crashes and server field collisions against `inviteCode` or `role`. Third, deriving half open local calendar budget periods dynamically at query time from `occurredAtMs` and `households.budgetResetDay` (`1..31`), clamping each month's boundary to its final calendar day when needed, keeps historical and current rollups accurate. A reset day edit intentionally reclassifies historical transactions because no period snapshots are stored. Periods use each device's local time zone, avoiding a new household field and migration at the cost of possible boundary differences for members in different zones. Fourth, routing `createHousehold`, `joinHouseholdByCode`, `rotateInviteCode`, and `removeMember` through Cloud Functions v2 Admin SDK callables backed by `users/{uid}` and `invites/{code}` lookup documents prevents any user from enumerating households or self assigning into another family's records, while avoiding per row `exists()` calls keeps `WriteBatch` security checks under Firestore's 20 lookup limit.

Reset days `29..31` are supported because some households need a cycle boundary near the end of the month. Clamping each boundary independently to `min(budgetResetDay, daysInMonth)` keeps periods consecutive, restores the configured day in later months, and needs no database migration because existing integer values from `1..28` remain valid.
