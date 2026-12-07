# 0006. Quick add sheet and activity ledger: Rationale

## Context

Hearth exists to make household expense and income capture fast enough that family members log purchases on the spot instead of forgetting them. Spec `0005` established the four tab navigation shell (`Home`, `Budgets`, `Loans`, `Activity`) with a central `+` button, leaving Quick Add and `Activity` as Slice 1 placeholders.

Several project forces shaped this Slice 2 design. First, Spec `0003` already provides the `transactions`, `categories`, `members`, `loans`, `receipts`, and `sync_outbox` tables along with `createTransaction`, `updateTransaction`, and `softDeleteTransaction`, so adding new tables or columns would create unnecessary migration work. Second, Hearth targets `iOS` and `Android` phones down to `320pt` width, supports both two decimal currencies (`USD`, `EUR`) and zero decimal currencies (`JPY`), and currently has `@gorhom/bottom-sheet` (`^5.2.14`) and `GestureHandlerRootView` installed in `package.json` and `src/app/_layout.tsx` with no native date picker module installed. Third, the family ledger must work completely offline and tolerate concurrent edits or deletions from other family members via background sync.

## Options considered

### Option 1: Bottom sheet modal presenter (`@gorhom/bottom-sheet`) with SQLite query filtering and zero schema migration

Present `QuickAddSheet`, `DatePickerSheet`, `TransactionDetailSheet`, and `MemberFilterSheet` using `@gorhom/bottom-sheet` wrapped with `BottomSheetModalProvider`, derive the last used category from existing SQLite history, and power `Activity` with a paginated `LEFT JOIN` SQLite `LIKE` query in `FlatList`.

**Pros**:
* Uses `@gorhom/bottom-sheet`, `react-native-reanimated`, and `GestureHandlerRootView` already installed in the custom development build, avoiding any native rebuild.
* Zero Drizzle schema changes or migrations; latest category preference syncs naturally across transactions.
* Native swipe to dismiss, backdrop scrim, and keyboard avoidance keep Quick Add ergonomic on small screens.

**Cons**:
* Requires a clean Jest mock for `@gorhom/bottom-sheet` inside `jest.setup.ts` for RNTL component tests.
* `LIKE` search across joined tables does not rank relevance like FTS5 if a family accumulates tens of thousands of entries.

### Option 2: React Native `Modal` sheets with Zustand session category memory

Build `QuickAddSheet` and secondary pickers using React Native's built in `Modal` plus `Animated` slides, and keep the most recently used category only in Zustand memory (resetting on restart).

**Pros**:
* Simpler to mock in Jest without configuring `@gorhom/bottom-sheet` test stubs.
* Zero reliance on native gesture handler worklets inside bottom sheets.

**Cons**:
* Loses natural drag down to dismiss behavior on the sheet grabber unless reimplemented manually with `PanResponder`.
* Session only category defaults reset after every cold app launch, adding an extra tap for regular expenses.

### Option 3: Expo Router `formSheet` modal routes with a dedicated local preferences table

Expose Quick Add and Transaction Detail as Expo Router modal routes (`src/app/quick-add.tsx`, `src/app/transaction/[id].tsx`) and add a Drizzle migration for a `local_preferences` table storing per mode default categories and quick chip presets.

**Pros**:
* Deep linkable URLs for transaction details and native iOS `formSheet` presentation.
* Explicit user preference persistence independent of transaction history.

**Cons**:
* Adds a Drizzle migration and extra table lifecycle work (including `wipeLocalData()` cleanup) for a preference easily derived from existing transactions.
* Nested sheets like `DatePickerSheet` and OS keyboard coordination inside Expo Router `formSheet` behave inconsistently between iOS and Android.

## Rationale

Option 1 best fits Hearth's constraints and existing foundation. Because `GestureHandlerRootView` and `@gorhom/bottom-sheet` are already present in `src/app/_layout.tsx` and `package.json`, Option 1 delivers the tactile drag to dismiss bottom sheet experience from the design prototype with zero native dependency changes or dev client rebuilds. Deriving the last used category from the latest active SQLite transaction satisfies the under five second entry goal across app restarts while avoiding a Drizzle migration and extra table cleanup in `wipeLocalData()`.

Equally important, keeping search and filtering inside a paginated `LEFT JOIN` SQLite query (`50` rows per page) handles offline filtering across all dates without loading an unbounded ledger into JS memory, while remaining easy to upgrade to FTS5 later if household history grows unexpectedly large. Collapsing the custom numeric keypad when the OS keyboard opens on `Merchant or source` or `Add note` resolves cramped vertical layouts on `320pt` devices, and scaling quick chips (`+500..+10000`) plus disabling decimals for `JPY` ensures the keypad respects every currency configured in Spec `0004`.
