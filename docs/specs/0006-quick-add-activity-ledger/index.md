# 0006. Quick add sheet and activity ledger

**Date**: 2026-12-06
**Status**: In Progress

## Summary

Hearth replaces its temporary Quick Add stub and Activity placeholder with a fast bottom sheet for logging expenses and income in under five seconds, paired with a searchable family activity ledger. Members tap amounts on a custom keypad scaled to the household currency, pick a category and optional date or note, and save straight to local storage so screens respond without waiting on a network connection. Tapping any row on Home or Activity opens a shared detail sheet where family members can inspect details, edit entries in Quick Add, or remove mistakes safely.

## Rationale

Reasoning, rejected options, and design context live in [rationale.md](rationale.md).

## Requirements

**User stories**:
* As a household member, I want to log an expense or income from anywhere in the app in under five seconds using a custom keypad and preselected category so capturing spending feels effortless even offline.
* As a family member, I want to search and filter our shared household transaction history by keyword, type, receipt status, or family member so I can quickly find past entries.
* As a household member, I want to tap any transaction on Home or Activity to view its full details, edit a mistake, or delete an entry cleanly across all family devices.

**Acceptance criteria**:
* **AC-1**: Tapping the centered `+` button on `HearthTabBar` (from Spec `0005`) opens the global `QuickAddSheet` (`@gorhom/bottom-sheet` inside a root `BottomSheetModalProvider` in `src/app/_layout.tsx`) in create mode (`Expense` and `Income` segments only, omitting `Loan Payment` and `Scan receipt` until Slices 4 and 5) without navigating away from the current tab; `QuickAddSheet` also opens in edit mode prefilled when triggered from `TransactionDetailSheet` for `expense` and `income` rows (allowing `Expense` and `Income` switching on edit, while keeping `Edit` hidden or disabled on `loan_payment` rows until Slice 4 integrates).
* **AC-2**: `QuickAddSheet` provides a custom numeric keypad (`max 7` integer digits plus `.` plus `2` decimal digits for two decimal currencies, or `max 9` integer digits for zero decimal currencies such as `JPY`, capped at `999,999,999` minor units), disables or hides `.` on zero decimal currencies, renders live typed strings preserving trailing `.` and `.X`, makes four currency scaled quick add chips (`+10`, `+25`, `+50`, `+100` for two decimal currencies; `+500`, `+1000`, `+5000`, `+10000` for zero decimal currencies) additive and clamped at `999,999,999` minor units (showing `"Maximum amount reached"` if capped), collapses the custom keypad while `BottomSheetTextInput` has OS keyboard focus and restores it via blur or `keyboardDidHide`, and formats all amounts with `tabular-nums` in `household.baseCurrency`.
* **AC-3**: When opening in create mode, `QuickAddSheet` preselects the household's most recently used active category for the active mode (`expense` or `income`, derived from the latest active transaction of that type and falling back to the first active category by `sortOrder ASC, name ASC`), defaults the date chip to `Today` (tapping opens an in app JS `DatePickerSheet` stacked via `stackBehavior="switch"`, capped at `Today`, Sunday week start, `6pt` horizontal padding so all `7` columns keep `44pt x 44pt` targets on `320pt` screens, stamping `Date.now()` for `Today` or local noon `12:00:00.000` for past dates while preserving `existing.occurredAtMs` on edit if the calendar day did not change), renders active members as an inline `ChipGroup` defaulted to the active member, and shows an inline notice with disabled Save if active categories or members are empty.
* **AC-4**: Saving in `QuickAddSheet` guards against same frame double taps via a synchronous `useRef` lock plus button `loading` state, validates `amountCents > 0` (`0` shows `"Enter an amount first"` without closing), prefills `Merchant or source` (`maxLength={120}`) with `existing.title` on edit and defaults empty text to the selected category name as `title`, expands `Add note` (`maxLength={1000}`) automatically on edit when `existing.note !== null` and normalizes blank notes to `null`, commits `createTransaction` or `updateTransaction` (preserving immutable `createdByMemberId`, leaving a soft deleted original `memberId` unchanged unless reassigned, and returning `NOT_FOUND` if a reassigned `memberId` is inactive or missing) atomically to SQLite and `sync_outbox`, bumps `useAppStore.dataRevision`, fires non blocking `syncEngine.flushOutbox(householdId)` when authenticated, closes the sheet (`onDismiss` synced with store), and shows a root `<Toast />` (`"Saved to Activity"` or `"Transaction updated"`).
* **AC-5**: `Activity` (`src/app/(tabs)/activity.tsx`) displays all active household transactions across all dates grouped under local calendar day headers (`Today`, DST safe `Yesterday`, or `Dec 4, 2026`), using `LEFT JOIN` with `deletedAtMs IS NULL` inside each `ON` clause for `categories`, `loans`, and `members` (showing fallback labels and avatars when joined rows are soft deleted, rendering `loan_payment` rows cleanly, and showing category or loan label plus truncated note as row subtitle), paginated in batches of `50` (`limit + 1` query, `ORDER BY occurredAtMs DESC, createdAtMs DESC, id DESC`) via a flat discriminated `FlatList` (`DayHeaderItem | TransactionRowItem`), reloading `Math.max(50, loadedCount)` on `dataRevision` and focus while resetting to `50` on filter changes or `RefreshControl`.
* **AC-6**: `Activity` provides a debounced (`150ms`) search input matching case insensitively across `transactions.title`, `transactions.note`, active `categories.name`, active `loans.name`, and active attributed `members.displayName` (trimmed, escaping `\`, `%`, and `_` with `ESCAPE '\'`, plus a clear button), a single select horizontal filter strip (`All`, `Expenses`, `Income`, `Loans`, `Has Receipt`), and a member filter chip (`Everyone` or selected member name) opening `MemberFilterSheet` (`Everyone` plus active members), showing distinct empty states (`"No transactions yet"` with `"Add transaction"` CTA vs `"No matching transactions"` with `"Clear filters"` resetting search, filter chip, and member filter).
* **AC-7**: Tapping any transaction row in `Activity` or `Home` `Recent` (replacing Spec `0005` `TransactionPreviewSheet`) opens the unified `TransactionDetailSheet` showing formatted amount, title, hidden note block when `null`, category or loan badge, local day label plus formatted date, attributed member, creator name if different, and receipt summary metadata (`receipt.merchant`, line item count, `totalCents` / `taxCents` in `receipt.currencyCode`, or `"Receipt attached (details syncing)"` if `hasReceipt` is true before the `receipts` row syncs); any active household member can tap `Edit` (dismissing detail before presenting `QuickAddSheet` in edit mode for `expense`/`income`) or `Delete` (showing an inline `Cancel` / `Confirm Delete` step, calling `softDeleteTransaction`, bumping `dataRevision`, triggering non blocking `syncEngine.flushOutbox` when authenticated, closing, and showing `"Transaction deleted"`).
* **AC-8**: Every interactive control across `QuickAddSheet`, `DatePickerSheet`, `TransactionDetailSheet`, `MemberFilterSheet`, and `Activity` enforces at least `44pt` by `44pt` touch targets, `tabular` numeric typography, zero hardcoded hex colors outside `src/theme/tokens.json`, clean layout down to `320pt` narrow screens (wrapping `QuickAddSheet` in `BottomSheetScrollView` with a sticky `BottomSheetFooter` Save button), root `<Toast />` mounted after `</BottomSheetModalProvider>` so toasts render above sheets, and graceful recovery if an open or submitted row was soft deleted via background sync (auto closing and showing `"This transaction was already deleted"` alongside `dataRevision` refresh).

## Decision

**Chosen option**: Option 1: Bottom sheet modal presenter (`@gorhom/bottom-sheet`) with SQLite query filtering and zero schema migration

We will build `QuickAddSheet`, `DatePickerSheet`, `TransactionDetailSheet`, and `MemberFilterSheet` on `@gorhom/bottom-sheet` inside a root `BottomSheetModalProvider` (with `<Toast />` mounted after it in `src/app/_layout.tsx`), drive `Activity` with a paginated SQLite `LEFT JOIN` query in `src/features/transactions/queries.ts`, and reuse Spec `0003` tables with zero Drizzle migration.

**Implementation skills**: `expo-router` (`expo/skills`, `.agents/skills/expo-router/`) · `expo-design-system` (`expo/skills`, `.agents/skills/expo-design-system/`) · `styling-nativewind-v4-expo` (`tristanmanchester/agent-skills`, `.agents/skills/styling-nativewind-v4-expo/`)

## Feature design

**Data model sketch**:
Zero new SQLite tables or columns and zero Drizzle migration are needed. Slice 2 reuses the existing Spec `0003` schema (`src/db/schema.ts`):

| Entity | PK | Foreign keys & cardinality | Key fields used in Slice 2 | Rules & constraints |
|---|---|---|---|---|
| `transactions` | `id` (UUIDv4) | `householdId` -> `households.id` (N:1), `memberId` -> `members.id` (N:1), `createdByMemberId` -> `members.id` (N:1), `categoryId` -> `categories.id` (N:1 nullable), `loanId` -> `loans.id` (N:1 nullable) | `type`, `amountCents` (> 0), `title` (1..120), `note` (1..1000 nullable), `occurredAtMs`, `hasReceipt`, `createdAtMs`, `updatedAtMs`, `deletedAtMs` | `expense` and `income` require active `categoryId` and `loanId = null`; `createdByMemberId` immutable after create; `updateTransaction` returns `NOT_FOUND` if reassigned `memberId` is inactive or missing; soft delete cascades to active `receipts` |
| `categories` | `id` (UUIDv4) | `householdId` -> `households.id` (N:1) | `name`, `kind` (`expense` \| `income`), `icon`, `colorToken`, `sortOrder`, `deletedAtMs` | Filtered by `deletedAtMs IS NULL` in Quick Add pickers; `LEFT JOIN` with `categories.deletedAtMs IS NULL` in `ON` clause so hidden deleted names never match search |
| `members` | `id` (UUIDv4) | `householdId` -> `households.id` (N:1) | `displayName`, `avatarColor`, `role`, `deletedAtMs` | Active members fill Quick Add and `MemberFilterSheet`; `LEFT JOIN` with `members.deletedAtMs IS NULL` in `ON` clause preserves historical attribution via fallback |
| `loans` | `id` (UUIDv4) | `householdId` -> `households.id` (N:1) | `name`, `icon`, `deletedAtMs` | Read only `LEFT JOIN` with `loans.deletedAtMs IS NULL` in `ON` clause so Slice 4 `loan_payment` rows render cleanly |
| `receipts` | `id` (UUIDv4) | `householdId` -> `households.id` (N:1), `transactionId` -> `transactions.id` (1:0..1) | `merchant`, `purchasedAtMs`, `currencyCode`, `totalCents`, `taxCents`, `lineItemsJson`, `deletedAtMs` | Read only summary metadata in `TransactionDetailSheet` when `hasReceipt = true`; soft deleted with parent transaction |
| `sync_outbox` | `id` (UUIDv4) | `householdId` -> `households.id` | `entityType`, `entityId`, `op`, `payloadJson`, `status` | Atomic local enqueue inside `createTransaction`, `updateTransaction`, and `softDeleteTransaction` |

Extended Zustand store state (`src/store/app-store.ts`, preserving Spec `0005` `selectedPeriodOffset`, `setSelectedPeriodOffset`, `resetSessionUi()`, `openQuickAdd`, and Spec `0008` loan sheet fields):
* `isQuickAddOpen: boolean`
* `quickAddMode: 'expense' | 'income'`
* `quickAddEditingTransactionId: string | null`
* `activeDetailTransactionId: string | null`
* `toastMessage: string | null`
* `dataRevision: number`
* Actions: `openQuickAddCreate(mode?)`, `openQuickAddEdit(transactionId)`, `closeQuickAdd()`, `openTransactionDetail(transactionId)`, `closeTransactionDetail()`, `showToast(message)`, `clearToast()`, `bumpDataRevision()`

**State transitions**:
Quick Add sheet lifecycle (`QuickAddState`):
* `closed` -> `open_create` (user taps center `+` button; resets amount string to `""`, picks latest/first active `expense` category, sets date to `Today`, selects active member)
* `closed` -> `open_edit` (user taps `Edit` on `TransactionDetailSheet`, which dismisses detail first; loads active transaction `title`, `note` auto expanded if non null, `occurredAtMs`, `memberId`, and formatted amount stripping `.00`; sets `selectedCategoryId = null` if original category was soft deleted)
* `open_create` | `open_edit` <-> mode switch (`Expense` <-> `Income` updates `categoryId` to the target mode's latest or first active category while keeping typed amount, date, and member)
* `open_create` | `open_edit` -> `submitting` (`useRef` lock acquired + Save button `loading = true` when `amountCents > 0`)
* `submitting` -> `closed` (SQLite write succeeds; bumps `dataRevision`, calls `syncEngine.flushOutbox` if authenticated, calls `closeQuickAdd()`, calls `showToast`)
* `submitting` -> `open_create` | `open_edit` | `closed` (validation error keeps sheet open with toast; `NOT_FOUND` on edit closes sheet, bumps `dataRevision`, and calls `showToast("This transaction was already deleted")`)

Activity feed load state (`ActivityLoadState`):
* `loading` -> `ready` (`listActivityTransactions()` returns `ok(page)`)
* `ready` -> `loading_more` (`FlatList` `onEndReached` while `hasMore === true`, appending next `50` items) -> `ready`
* `ready` -> `ready` (`dataRevision` / focus refreshes `Math.max(50, loadedCount)` rows from `offset = 0`; filter/search change or `RefreshControl` resets to `limit = 50, offset = 0`)
* `loading` | `ready` -> `error` (SQLite read returns `err(storageError)`) -> `loading` (`Retry` button or `dataRevision` bump)

**API surface**:

| Surface / File | Kind | Key inputs | Key outputs | Auth / Guard | Key errors |
|---|---|---|---|---|---|
| `resolveActiveHouseholdContext` (`src/features/transactions/context.ts`) | SQLite + Auth helper | Optional `firebaseAuth().currentUser?.uid` | `Result<{ household, actorMember, members } \| null, StorageError>` | Active `households` and `members` (`deletedAtMs IS NULL`) | `STORAGE_ERROR` |
| `listActivityTransactions` (`src/features/transactions/queries.ts`) | Local SQLite query | `{ householdId, searchQuery?, filter: 'all' \| 'expense' \| 'income' \| 'loan_payment' \| 'has_receipt', memberId?, limit?: 50, offset?: 0 }` | `Result<ActivityPage, StorageError>` (`items`, `hasMore` via `limit + 1`) | Scoped to active `householdId`, `ORDER BY occurredAtMs DESC, createdAtMs DESC, id DESC` | `VALIDATION_ERROR`, `STORAGE_ERROR` |
| `getTransactionDetail` (`src/features/transactions/queries.ts`) | Local SQLite query | `{ householdId, transactionId }` | `Result<TransactionDetail, StorageError>` (row, category, loan, attributedMember, creatorMember, receiptSummary) | Scoped to active `householdId` | `NOT_FOUND`, `STORAGE_ERROR` |
| `getLatestCategoryForType` (`src/features/transactions/queries.ts`) | Local SQLite query | `{ householdId, kind: 'expense' \| 'income' }` | `Result<string \| null, StorageError>` | Scoped to active `householdId` and active `categories` | `STORAGE_ERROR` |
| `updateTransaction` (`src/features/transactions/repository.ts`) | SQLite mutation (hardened) | `UpdateTransactionInput` (validates active `memberId` in `householdId` when provided) | `Result<TransactionRow, StorageError>` | Scoped to active `householdId` | `NOT_FOUND`, `VALIDATION_ERROR`, `STORAGE_ERROR` |
| `createTransaction` & `softDeleteTransaction` (`src/features/transactions/repository.ts`) | Existing Spec `0003` mutations | `CreateTransactionInput` / `{ householdId, transactionId }` | `Result<TransactionRow, StorageError>` | Active household member (`actorMemberId`) | `FORBIDDEN`, `NOT_FOUND`, `VALIDATION_ERROR`, `STORAGE_ERROR` |
| `keypad.ts` (`src/features/transactions/keypad.ts`) | Pure domain helpers | `{ rawInput, key, decimals }` / `amountCents` / `currencyCode` | Typed string, minor units (`<= 999_999_999`), live display string, quick chip tuple, edit prefill string | Pure deterministic logic | Clamps additive quick chips at `999_999_999` |
| `date-labels.ts` (`src/features/transactions/date-labels.ts`) | Pure local date helpers | `occurredAtMs`, `nowDate`, `selectedDate`, `existingOccurredAtMs?` | `'Today' \| 'Yesterday' \| 'MMM d' \| 'MMM d, yyyy'` and epoch ms | Device local calendar (`new Date(y, m - 1, d - 1)` DST safe) | None |
| `QuickAddSheet` & `DatePickerSheet` (`src/features/transactions/components/`) | `@gorhom/bottom-sheet` modals | `useAppStore`, `BottomSheetScrollView`, `BottomSheetTextInput`, `BottomSheetFooter` | Persisted transaction + `dataRevision` + optional `flushOutbox` + `Toast` | Active household & member; disabled Save on empty categories/members | Inline/toast errors (`$0`, cap, `NOT_FOUND`) |
| `TransactionDetailSheet` (`src/features/transactions/components/TransactionDetailSheet.tsx`) | `@gorhom/bottom-sheet` modal | `activeDetailTransactionId` | Detail view, `Edit` (for `expense`/`income`), inline `Confirm Delete`, receipt summary | Active `householdId` | Auto closes with toast on `NOT_FOUND` |
| `src/app/(tabs)/activity.tsx` & `MemberFilterSheet` | Expo Router tab + sheet | Debounced search (`150ms`), 5 way filter chip, member picker, `FlatList` | Grouped ledger rows + pagination + pull to refresh + `TransactionDetailSheet` | Protected by root layout | Retry card on SQLite failure |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Resolve active `householdId` & `actorMemberId` | Household ID, `baseCurrency`, signed in member | `resolveActiveHouseholdContext()`: active SQLite `households` (`ORDER BY createdAtMs ASC LIMIT 1`) and `members` matching `firebaseAuth().currentUser?.uid` (falling back to first active `members` row in pre auth dev builds) |
| Currency decimals, live keypad display & quick chips | `0` decimals (`JPY`) or `2` decimals; live formatted amount; `[10, 25, 50, 100]` or `[500, 1000, 5000, 10000]` | `households.baseCurrency` -> `getCurrencyDecimals(baseCurrency)`; live string preserves trailing `.` / `.X` while `formatCurrencyCents()` formats saved values |
| Default category in Quick Add | Preselected `categoryId` per mode | `getLatestCategoryForType()`: most recent active `transactions.categoryId` (`transactions.deletedAtMs IS NULL`, joined to active `categories` where `categories.deletedAtMs IS NULL`, `ORDER BY createdAtMs DESC LIMIT 1`), else first active `categories.id` (`ORDER BY sortOrder ASC, name ASC`) |
| Transaction `title` & `note` on Save | Non empty `title` (`1..120`) and nullable `note` (`1..1000` or `null`) | Trimmed `Merchant or source` input if non empty, else selected `category.name` (from active `categories` row); trimmed `Add note` input if non empty, else `null` |
| Transaction `occurredAtMs` on Save | Epoch milliseconds | If editing and `selectedDate` equals `toLocalCalendarDate(new Date(existing.occurredAtMs))`, preserve `existing.occurredAtMs`; else if `selectedDate` equals device `Today`, `Date.now()`; else `new Date(year, month - 1, day, 12, 0, 0, 0).getTime()` |
| Activity day headers & Quick Add date chip | `'Today'`, `'Yesterday'`, `'MMM d'`, or `'MMM d, yyyy'` | Computed from `toLocalCalendarDate(new Date(occurredAtMs))` vs device `Today` and `new Date(y, m - 1, d - 1)` |
| Activity row subtitle, badges & fallbacks | Subtitle (`categoryOrLoanLabel` + optional truncated note), fallback avatar color, receipt icon | `LEFT JOIN` (`deletedAtMs IS NULL` inside `ON` clause) against `categories`, `loans`, `members`; fallbacks `'Uncategorized'`, `'Loan'`, `'Former member'` (neutral `surfaceMuted` / `textSecondary` avatar fallback from `tokens.ts`) |
| Detail receipt summary | Merchant, line item count, total & tax, or syncing label | `receipts` row joined on `transactionId` formatted in `receipt.currencyCode` (`JSON.parse(lineItemsJson).length`), falling back to `"Receipt attached (details syncing)"` if `tx.hasReceipt` is true without a local `receipts` row |
| Search match fields & member list | Case insensitive matches; `'Everyone'` + active members | Escaped `LIKE ... ESCAPE '\'` across `transactions.title`, `transactions.note`, `categories.name`, `loans.name`, and `members.displayName`; `members` filtered by `householdId` and `deletedAtMs IS NULL` (`ORDER BY createdAtMs ASC`) |

**Key invariants**:
* Every local transaction mutation (`createTransaction`, `updateTransaction`, `softDeleteTransaction`) writes both SQLite and `sync_outbox` atomically, increments `useAppStore.dataRevision`, and triggers `void syncEngine.flushOutbox(householdId)` only when `firebaseAuth().currentUser` is present.
* Blank `note` strings are normalized to `null` before repository calls, and `updateTransaction` returns `NOT_FOUND` if a provided `memberId` does not belong to an active member of `householdId`.
* Keypad entry never exceeds `7` integer + `2` decimal digits (2 decimal) or `9` integer digits (`0` decimal `JPY`), and additive quick chips clamp at `999_999_999` minor units.
* Every `@gorhom/bottom-sheet` modal stays mounted and wires `onDismiss` idempotently to Zustand; `Toast` mounts in `src/app/_layout.tsx` after `</BottomSheetModalProvider>` so toasts render above open sheets.
* Every interactive button, chip, keypad key, calendar cell (`6pt` horizontal sheet padding on `DatePickerSheet`), and row enforces at least `44pt x 44pt` touch targets, `tabular` numeric typography, and zero hardcoded hex colors outside `src/theme/tokens.json`.

**Security model**:
* **Scope**: Private household financial ledger stored locally in SQLite and synced only within the authenticated user's household in Firestore (Specs `0003` and `0004`).
* **Tenancy and role rules**: Collaborative household ledger model matching Spec `0003` Firestore rules. Any active member of `householdId` can create, view, edit, and soft delete household transactions. `createdByMemberId` is set from `actorMemberId` on creation and immutable on edit. `updateTransaction` verifies reassigned `memberId` belongs to an active member of `householdId`.
* **Local isolation**: All reads and writes require a resolved `householdId`; account sign out or UID switching runs Spec `0003` / `0004` `wipeLocalData()` before loading another account.

**Critical test scenarios**:
* Under five second expense creation: Tapping `+`, `+25`, and `Save Expense` without typing creates an `expense` transaction with `title` equal to the preselected category name, `note = null`, `occurredAtMs` today, enqueues `sync_outbox`, bumps `dataRevision`, shows `"Saved to Activity"` above the sheet portal, and updates `Home` `Recent` and `Activity`, verifies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-8**.
* Zero decimal `JPY` keypad, quick chip clamp, and double tap lock: With `baseCurrency = 'JPY'`, Quick Add disables `.`, shows `+500..+10000` chips, clamps additive taps at `999,999,999` with `"Maximum amount reached"`, shows `"Enter an amount first"` on `$0` Save, and blocks same frame double inserts via `useRef` lock, verifies **AC-2**, **AC-4**, **AC-8**.
* Backdating, `320pt` calendar grid, and OS keyboard collapse: Selecting `Yesterday` in `DatePickerSheet` (fitting `7 x 44pt` cells inside `320pt` width) stamps local noon `12:00:00.000`; focusing `BottomSheetTextInput` collapses the custom keypad and `keyboardDidHide` / blur restores it, verifies **AC-2**, **AC-3**, **AC-8**.
* Search, single select filters, pagination, and deleted joins: Searching `"groceries"` (debounced `150ms`, escaping `%`/`_`), switching filter chips (`All`, `Expenses`, `Income`, `Loans`, `Has Receipt`), selecting a member via `MemberFilterSheet`, paginating past `50` rows, hiding soft deleted join names from search while rendering fallback labels, and tapping `Clear filters` work deterministically, verifies **AC-5**, **AC-6**.
* Detail, edit, delete, and remote conflict handling: Tapping rows in `Home` `Recent` or `Activity` opens `TransactionDetailSheet` (hiding `Edit` on `loan_payment`, showing `"Receipt attached (details syncing)"` when receipt row is pending); `Edit` preserves unchanged past date timestamps and updates fields; inline `Confirm Delete` calls `softDeleteTransaction`; background `NOT_FOUND` delete auto closes open detail or edit sheets with `"This transaction was already deleted"`, verifies **AC-1**, **AC-4**, **AC-7**, **AC-8**.

## Build plan

Ordered in Tracer Bullet vertical slices (pure domain helpers, hardened repository/queries, and store first, followed by global Quick Add sheet + root portal/toast layering, unified Detail sheet on Home, Activity screen, and automated tests):

1. Add `keypad.ts` (`src/features/transactions/keypad.ts`), `date-labels.ts` (`src/features/transactions/date-labels.ts`), and `resolveActiveHouseholdContext` (`src/features/transactions/context.ts`), harden `updateTransaction` in `src/features/transactions/repository.ts` to return `NOT_FOUND` on inactive/missing `memberId`, add `listActivityTransactions`, `getTransactionDetail`, and `getLatestCategoryForType` (`src/features/transactions/queries.ts`), and extend `src/store/app-store.ts` cleanly (preserving Spec `0005` / Spec `0008` fields) with Quick Add, Detail, and Toast state, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**.
2. Mount `BottomSheetModalProvider` and root `<Toast />` (after `</BottomSheetModalProvider>`) in `src/app/_layout.tsx`, build `QuickAddSheet` and `DatePickerSheet` (`src/features/transactions/components/`) on `@gorhom/bottom-sheet` (`BottomSheetScrollView`, `BottomSheetTextInput`, `BottomSheetFooter`, `keyboardDidHide` recovery, `useRef` submit lock), and replace `QuickAddStubModal` in `src/app/(tabs)/_layout.tsx`, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-8**.
3. Build `TransactionDetailSheet` (`src/features/transactions/components/TransactionDetailSheet.tsx`) with receipt summary/syncing fallback, `Edit` handoff (`Expense`/`Income` only), inline `Confirm Delete`, and remote `NOT_FOUND` auto close, and replace Spec `0005` `TransactionPreviewSheet` on `Home` `Recent` taps (`src/app/(tabs)/index.tsx`), satisfies **AC-1**, **AC-4**, **AC-7**, **AC-8**.
4. Build `MemberFilterSheet` (`src/features/activity/components/MemberFilterSheet.tsx`), `useActivityFeed` (`src/features/activity/use-activity-feed.ts`), and replace the Slice 1 placeholder in `src/app/(tabs)/activity.tsx` with the debounced search bar, 5 way single select filter strip, member picker, paginated grouped `FlatList`, distinct empty states, and `TransactionDetailSheet` wiring, satisfies **AC-5**, **AC-6**, **AC-7**, **AC-8**.
5. Update `jest.setup.ts` for `@gorhom/bottom-sheet` modal gating and add Jest unit tests (`keypad.ts`, `date-labels.ts`, `updateTransaction` `memberId` validation, `queries.ts` search/escaping/filters/pagination/deleted joins) plus RNTL component tests (`QuickAddSheet`, `DatePickerSheet`, `TransactionDetailSheet`, `Activity`), satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**.

## Consequences

**Positive**:
* Completes the core daily capture and inspection loop for Hearth with zero Drizzle migrations and zero new native package builds.
* Unifies row inspection, editing, and soft deletion across both `Home` `Recent` and `Activity` through one shared `TransactionDetailSheet` while keeping `Toast` visible above open sheets.
* Keeps Quick Add responsive under five seconds even offline by reading and writing strictly against local SQLite and pushing to Firestore only when authenticated.

**Negative / tradeoffs**:
* Running SQLite `LIKE` search across `5` joined columns trades full text index speed for zero schema migration; at household transaction volumes (thousands of rows) this stays sub millisecond, though an FTS5 virtual table would be needed if households ever reach tens of thousands of entries.
* Mocking `@gorhom/bottom-sheet` cleanly in `jest.setup.ts` adds test harness setup so RNTL tests gate modal visibility rather than rendering closed portals unconditionally.
* Leaving `Loan Payment` editing and `Scan receipt` out of Slice 2 keeps the UI clean today, meaning Slices 4 and 5 will integrate `Loan Payment` and `Scan receipt` into `QuickAddSheet` later.

**Neutral**:
* Replaces Spec `0005` `QuickAddStubModal`, `TransactionPreviewSheet`, and placeholder `src/app/(tabs)/activity.tsx` cleanly as planned in the Slice 1 -> Slice 2 roadmap.

## Follow-up

* [ ] When Slice 4 (`Loans tracker & payment logging`, Spec `0008`) integrates with Slice 2, merge the `Loan Payment` mode and `loan_payment` edit support into `QuickAddSheet` while keeping `Home` and `Loans` callers unchanged.
* [ ] When Slice 5 (`Receipt OCR & parser proxy`) is designed, add the conditional `Scan receipt` trigger on `Expense` mode and expand the receipt summary section in `TransactionDetailSheet` to open the full receipt viewer.
