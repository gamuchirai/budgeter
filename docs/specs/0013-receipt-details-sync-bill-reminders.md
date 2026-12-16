# 0013. Receipt details sync and local bill reminders

**Date**: 2026-12-16
**Status**: Proposed

## Summary

Hearth locks down receipt cloud syncing so only parsed receipt details (merchant, date, total, tax, and line items) sync through Firestore while receipt photos stay strictly on the scanning phone, and removes unused Firebase Storage dependencies from the app and emulator setup. Alongside that privacy boundary, Hearth adds local device notifications using `expo-notifications` to remind household members at 9:00 AM local time before loan due dates and alert them when monthly category spending crosses 80% or 100%. Every scheduled notification ID and sent alert record lives in a local only SQLite table so restarts, offline edits, and family sync never send duplicate alerts or leak reminders after sign out.

## Context

> ⚠️ Premise note: Scope item 12 (`Receipt cloud storage & bill reminders` in [scope.md](../scope/scope.md)) originally planned to upload compressed receipt thumbnails to Firebase Cloud Storage. Because you explicitly decided that receipt photos must never upload to the cloud and must stay strictly on the scanning phone (already established in Spec [0012](0012-receipt-ocr-parser-proxy/index.md)), this spec narrows the cloud receipt scope to enforcing details only sync (`storagePath == null`) and removing unused Firebase Storage hooks, while dedicating the new implementation work to local device loan and budget reminders.

Hearth already syncs structured receipt details across household devices via Firestore in Spec `0003` and keeps photos in private app document storage in Spec `0012`, and Spec `0014` already removed `@react-native-firebase/storage` from `package.json` and configured `expo-notifications` in `app.config.ts`. Yet `firebase.json` still reserves a Storage emulator port, and `firestore.rules` plus client Zod schemas still permit a non null `storagePath` string. Leaving those storage hooks open invites accidental future image uploads.

At the same time, Spec `0011` (`Family Hub`) already added and synced per member `alert80PctEnabled` and `billDueAlertsEnabled` switches, and Specs `0007` and `0008` already render in app banners when the app is open, but nothing actually notifies a family member on their phone lock screen before a loan payment is due or when another member's synced expense pushes a category past 80% or 100%. Without a careful local reconciliation layer, multi device family sync, initial household join bootstraps, loan payments logged on another phone, billing reset day edits, and shared device sign outs would cause missed reminders, stale alerts for paid loans, or notification floods.

## Requirements

**User stories**:
- As a privacy conscious household member, I want only parsed receipt details synced across family devices with receipt photos kept strictly on the scanning phone and unused cloud storage SDKs removed so my family sees expense breakdowns without storing personal photos in the cloud.
- As a household member, I want local phone reminders 3 days before and on each unpaid loan due date at 9:00 AM local time so I never miss a payment when Hearth is closed.
- As a household member, I want at most one local notification per tier when a monthly budget crosses 80% or 100% from my own or a family member's synced expense so we can adjust spending before the cycle ends.

**Acceptance criteria**:
- **AC-1**: `syncedReceiptDocSchema` in `src/features/sync/schemas.ts`, `createReceiptInputSchema` and `updateReceiptInputSchema` in `src/features/receipts/repository.ts`, and `isValidReceipt()` in `firestore.rules` strictly require `storagePath == null` (defaulting `null` when omitted) alongside existing rejections of `localImageUri` and `ocrRawText`; `emulators.storage` is removed from `firebase.json` (confirming `@react-native-firebase/storage` remains absent from `package.json` per Spec `0014`), while synced receipt details (`merchant`, `purchasedAtMs`, `currencyCode`, `totalCents`, `taxCents`, `lineItemsJson`) continue syncing via Firestore `receipts` (keeping `receipts.storagePath` as a nullable SQLite column always written as `null` to avoid a destructive column drop migration, and updating pre 0013 test fixtures such as `__tests__/features/sync/engine.test.ts` to `null`).
- **AC-2**: `src/db/schema.ts` adds the local only `local_notification_state` SQLite table (`id`, `household_id`, `kind`, `target_id`, `month_key`, `stage`, `os_notification_id`, `fire_at_ms`, `sent_at_ms`, `updated_at_ms`) plus nullable `permission_prompt_dismissed_at_ms` and `budget_alert_baseline_seeded_at_ms` columns on singleton `auth_session_state` with a bundled Drizzle migration (`drizzle/`); `local_notification_state` never enters `sync_outbox`; `truncateAllTables()` in `src/db/client.ts` remains synchronous across all `12` SQLite tables, while async `wipeLocalData()` and `syncEngine` membership revocation invoke non failing OS notification cancellation (`cancelAllScheduledNotificationsAsync()`, skipped for non default test DB instances) so signing out never leaves another user's reminders on the device.
- **AC-3**: Using the `expo-notifications` setup already frozen in `package.json`, `app.config.ts` (monochrome icon `./assets/images/android-icon-monochrome.png`, accent `#3B28CC`, `enableRemoteNotifications: false`), and `jest.setup.ts` by Spec `0014`, Hearth registers Android channels `bill_reminders` named `'Bill reminders'` and `budget_alerts` named `'Budget alerts'` at `AndroidImportance.DEFAULT`; toggling `Bill due alert` or `80% budget alert` ON in `FamilyHub` (replacing the `"Notifications are not scheduled here."` copy in `src/app/family-hub.tsx` with `"These settings affect only your member profile and control local reminders on this device."`) requests OS notification permission when `canAskAgain !== false` and status is not granted (mapping `PROVISIONAL` as granted), while `Home` (`selectedPeriodOffset === 0`, below `SafeToSpendCard`, resolving `actor` from `HomeDashboardSnapshot.members`) displays a non blocking dismissible permission card (`"Turn on local reminders"` / `Enable reminders` / `Not now`) when either toggle is `true`, OS status is `'undetermined'`, and `auth_session_state.permissionPromptDismissedAtMs === null`; when OS permission is `'denied'` or `canAskAgain === false`, member toggles stay saved and synced in SQLite and Firestore, `FamilyHub` renders an inline card inside `My alert preferences` with `Open Settings` (`Linking.openSettings()` wrapped in `try/catch` + error `Toast`, `>= 44pt` touch target), both screens refresh permission state on `AppState` `'active'`, and Hearth relies on existing in app banners.
- **AC-4**: When the active signed in member has `billDueAlertsEnabled === true` and OS permission is granted, Hearth schedules local OS notifications on channel `bill_reminders` at `9:00 AM` local device time (`before_3d` computed via 3 calendar day step back and local `new Date(y, m - 1, d, 9, 0, 0, 0)`, and `due_day` at local `9:00 AM` on the clamped due date) across both the current billing cycle (`currentWindow.monthKey`) and next billing cycle (`nextWindow.monthKey`, computed via `resolveCycleDueDateInWindow(dueDayOfMonth, nextWindow)` without duplicating a short month fallback date) for every active loan with `remainingPrincipalCents > 0`, `paidCents === 0` in that cycle, and `reminderDismissedMonth !== cycleMonthKey`, skipping any trigger timestamp `<= nowMs` (relying on `Home`'s `LoanReminderBanner` for already due or overdue loans) and storing `osNotificationId` and `fireAtMs` in `local_notification_state`; whenever a loan becomes paid in that cycle, paid off, dismissed, soft deleted, `billDueAlertsEnabled` turns `false`, or `loan.name`, `budgetResetDay`, or `dueDayOfMonth` shifts, reconciliation cancels obsolete OS notification IDs (plus any orphaned schedules from `getAllScheduledNotificationsAsync()`) and deletes their `local_notification_state` rows.
- **AC-5**: When the active signed in member has `alert80PctEnabled === true` and OS permission is granted, evaluating active budgets (`limitCents > 0`) in the current billing cycle (`getBudgetPeriodWindow(currentDate, budgetResetDay)`) fires at most one immediate local OS notification (passing `{ channelId: 'budget_alerts' }` on Android and `null` on iOS) per category per `monthKey` for `warning_80` (`spentCents * 5 >= limitCents * 4 && spentCents < limitCents`) and at most one for `over_100` (`spentCents >= limitCents`), recording `sentAtMs` in `local_notification_state` (keeping rows even if the budget is soft deleted or the toggle turns off later in the same cycle, and when a single expense jumps directly from under 80% to 100% or over, firing `over_100` while recording both `over_100` and `warning_80` so only one alert fires); on the first reconcile after `sync_state.bootstrapComplete === true` while `auth_session_state.budgetAlertBaselineSeededAtMs === null`, Hearth silently seeds already crossed thresholds in `local_notification_state` and stamps `budgetAlertBaselineSeededAtMs` without firing OS notifications, while later local saves, incremental sync pulls or listeners, and `budgetResetDay` changes fire newly crossed alerts.
- **AC-6**: Every loan reminder and budget threshold notification uses fixed privacy safe lock screen copy (`before_3d`: title `"Upcoming bill reminder"`, body `"<loanName> due in 3 days"`; `due_day`: title `"Bill due today"`, body `"<loanName> is due today"`; `warning_80`: title `"Budget warning"`, body `"<categoryName> reached 80% of monthly budget"`; `over_100`: title `"Budget alert"`, body `"<categoryName> reached 100% of monthly budget"`), never exposing dollar amounts, balances, or account numbers; `Notifications.setNotificationHandler` registers at module scope in `src/app/_layout.tsx` presenting foreground banners (`shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false`) without emitting extra duplicate `Toast` messages inside `QuickAddSheet`.
- **AC-7**: Notification reconciliation (`reconcileLocalNotifications()`) executes serialized inside a single flight mutex with a wipe epoch guard on auth ready boot, `AppState` foreground resume, `useAppStore.dataRevision` updates after local mutations, and `syncEngine` `onDataChanged` (leaving its `() => void` signature unchanged), and prunes `local_notification_state` rows where `monthKey < oldestKeptMonthKey` (keeping the current cycle plus 2 preceding cycles and any future next cycle rows); unsupported runtimes, unpermitted states, and Android 14+ best effort scheduling limits degrade safely without blocking transaction capture.
- **AC-8**: Every notification carries `content.data = { householdId, kind, targetId }` and handles `DEFAULT_ACTION_IDENTIFIER` taps after `useAuthStore` reaches `'ready'` and `(tabs)` mounts (tracking handled `notification.request.identifier` values so cold start `getLastNotificationResponseAsync()` is never lost before auth ready or overwritten by `RootLayout`'s `/(tabs)` redirect, and dismissing any open modal such as `/family-hub` on warm taps): matching `loan_due` taps navigate to `/(tabs)/loans` and call `openQuickAddLoan(targetId)` when the loan remains active and unpaid (showing `"This loan is already paid off"` or `"Loan no longer active"` via `Toast` otherwise), matching `budget_threshold` taps navigate to `/(tabs)/budgets`, and mismatched `householdId` payloads are ignored.
- **AC-9**: Permission cards and interactive controls in `Home` and `FamilyHub` use `design.md` tokens (`src/theme/tokens.json`) exclusively with `>= 44pt` touch targets and accessible labels, and pass Jest unit tests (reusing the `expo-notifications` mock in `jest.setup.ts`, testing clamped 3 day lead math across short months and daylight saving boundaries, past timestamp skipping, `warning_80` and `over_100` deduplication, persistent bootstrap seeding, pruning, privacy copy, and `__tests__/db/client.test.ts` / `__tests__/db/schema.test.ts` updated to `12` tables), Firestore Security Rules emulator tests (`storagePath == null`), sync schema tests, and RNTL component tests (`Beta` tier).

## Options considered

### Option 1: Local `expo-notifications` with SQLite `local_notification_state` reconciliation and Firestore `storagePath == null` lock

Keep all receipt images on the capturing phone while tightening `syncedReceiptDocSchema` and `firestore.rules` to reject non null `storagePath` and removing the Storage emulator config. Use `expo-notifications` (already frozen in `package.json` and `app.config.ts` by Spec `0014`) with a pure reconciliation planner, a thin OS adapter, and one local only SQLite table (`local_notification_state`) that tracks scheduled loan notification IDs and sent budget threshold alerts across restarts, sync pulls, and sign outs.

**Pros**:
- Works 100% offline and on the free Firebase Spark plan with zero server push infrastructure, FCM token tables, or Firebase Storage costs.
- Reconciles deterministically across local saves, remote family payments or expenses, `budgetResetDay` changes, and shared device sign outs.
- Keeps Expo SDK 58 tooling unified and cuts unused native Firebase Storage dependencies out of custom dev builds.

**Cons**:
- Budget threshold alerts fire when the app wakes on foreground resume or runs a sync pull rather than as background server pushes when the app is force closed.
- Requires running on a Spec `0014` custom EAS build that already includes `expo-notifications` (cannot run on older binaries built before Spec `0014`).

### Option 2: Two separate SQLite tables with `@notifee/react-native`

Split tracking into separate `loan_reminder_schedules` and `budget_threshold_notifications` tables and integrate `@notifee/react-native` for local triggers and Android channels.

**Pros**:
- Gives finer native Android notification styling controls via Notifee.
- Keeps loan schedule columns and budget alert columns strictly typed in separate tables.

**Cons**:
- Adds a third party native library outside Expo's official SDK plugin ecosystem, increasing EAS build and RN 0.88 compatibility maintenance.
- Duplicates repository boilerplate and wipe logic for two tiny local tables storing less than a few dozen rows.

### Option 3: Firebase Cloud Functions FCM push notifications with server scheduling

Store device FCM tokens per member in Firestore and deploy Cloud Functions (`onDocumentWritten` triggers plus Cloud Scheduler) to push loan and budget alerts from the backend.

**Pros**:
- Can wake a closed phone immediately when another family member logs a budget crossing expense.

**Cons**:
- Requires Firebase Blaze billing, Cloud Scheduler, FCM token lifecycle management, and server side period/loan math duplicating SQLite queries.
- Fails completely to schedule or fire reminders when the device is offline.

## Decision

**Chosen option**: Option 1: Local `expo-notifications` with SQLite `local_notification_state` reconciliation and Firestore `storagePath == null` lock

We will enforce details only receipt sync by locking `storagePath == null` in `syncedReceiptDocSchema` and `firestore.rules` while removing `@react-native-firebase/storage`, and implement local loan due reminders plus 80% and 100% budget threshold alerts using `expo-notifications` driven by a unified `local_notification_state` SQLite table and serialized reconciler.

**Implementation skills**: `expo-router` (`expo/skills`, `.agents/skills/expo-router/`) · `expo-dev-client` (`expo/skills`, `.agents/skills/expo-dev-client/`) · `expo-design-system` (`expo/skills`, `.agents/skills/expo-design-system/`) · `styling-nativewind-v4-expo` (`tristanmanchester/agent-skills`, `.agents/skills/styling-nativewind-v4-expo/`)

## Rationale

This design resolves both halves of Slice 7 cleanly within Hearth's offline first, privacy strict architecture. Removing `@react-native-firebase/storage` and locking `storagePath == null` in both `syncedReceiptDocSchema` and `firestore.rules` guarantees that Spec `0012`'s local only photo invariant holds at the database boundary too, without needing a risky SQLite `ALTER TABLE DROP COLUMN` migration on existing `receipts` tables.

Using `expo-notifications` with one `local_notification_state` table beats Notifee or FCM server pushes because it stays compatible with Expo SDK 58, runs offline without Blaze cloud schedulers or FCM token tables, and shares one wipe and pruning lifecycle. Persisting `permissionPromptDismissedAtMs` and `budgetAlertBaselineSeededAtMs` on `auth_session_state` keeps `local_notification_state` strictly typed per target entity and makes bootstrap flood prevention crash safe across `useAuthStore` transitions from `'bootstrapping'` to `'ready'` without altering `syncEngine.onDataChanged`. Serializing `reconcileLocalNotifications()` behind a wipe epoch fence guarantees that sign out cancellation never races with an in flight schedule write.

## Feature design

**Data model sketch**:

Adds one local only SQLite table (`local_notification_state`), extends singleton `auth_session_state` with two nullable local timestamps, reuses `members`, `loans`, `budgets`, `categories`, and `transactions` from Spec `0003` with zero synced schema changes, and tightens `receipts.storagePath` validation to `null`:

| Entity | Primary key | Foreign keys | Cardinality | Key fields and rules |
|---|---|---|---|---|
| `local_notification_state` (SQLite local only) | `id` (`text`, deterministic `loan:<loanId>:<monthKey>:<stage>` or `budget:<categoryId>:<monthKey>:<stage>`) | Logical links to `households.id`, `loans.id`, `categories.id` | `households` `1:N`; `loans` or `categories` `1:N` per `monthKey` | `household_id` (`householdId`), `kind` (`'loan_due' \| 'budget_threshold'`), `target_id` (`targetId`), `month_key` (`monthKey`, `'YYYY-MM'`), `stage` (`'before_3d' \| 'due_day' \| 'warning_80' \| 'over_100'`), `os_notification_id` (`osNotificationId`, null), `fire_at_ms` (`fireAtMs`, null), `sent_at_ms` (`sentAtMs`, null), `updated_at_ms` (`updatedAtMs`, req); `idx_local_notification_state_household_kind_month`; exports `LocalNotificationStateRow` and `NewLocalNotificationStateRow`; wiped on `truncateAllTables()`; never enters `sync_outbox`; rows with `monthKey < oldestKeptMonthKey` pruned |
| `auth_session_state` (SQLite local only, extended) | `id` (`integer` singleton `1`) | None | Singleton | Adds `permission_prompt_dismissed_at_ms` (`permissionPromptDismissedAtMs`, integer null) and `budget_alert_baseline_seeded_at_ms` (`budgetAlertBaselineSeededAtMs`, integer null); reset on `truncateAllTables()` |
| `receipts` (SQLite + Firestore) | `id` (`text`, UUIDv4) | `householdId` to `households.id`, `transactionId` to `transactions.id` | `transactions` `1:0..1` active | Synced details unchanged; `storagePath` constrained to `null` in `syncedReceiptDocSchema`, `receipts/repository.ts`, and `firestore.rules` (`data.storagePath == null`); `localImageUri` and `ocrRawText` remain local only |
| `members` (SQLite + Firestore) | `id` (`text`, UUIDv4) | `householdId` to `households.id` | `households` `1:N` | Reuses `alert80PctEnabled` and `billDueAlertsEnabled` (`boolean`, default `true`, self writable in `FamilyHub`) |

**State transitions**:

Notification permission and prompt card lifecycle (`'undetermined' | 'granted' | 'denied'` where iOS `PROVISIONAL` maps to `'granted'` and Android `canAskAgain === false` routes to Settings):
- `undetermined` (`actor.alert80PctEnabled || actor.billDueAlertsEnabled` and `auth_session_state.permissionPromptDismissedAtMs === null` and `selectedPeriodOffset === 0`): `Home` shows dismissible permission card (`Enable reminders` -> `requestPermissionsAsync()` + `reconcileLocalNotifications()`, `Not now` -> sets `permissionPromptDismissedAtMs = nowMs`); toggling either switch ON in `FamilyHub` also calls `requestPermissionsAsync()` when `canAskAgain !== false`.
- `granted`: Permission cards hidden; `reconcileLocalNotifications()` schedules active loan reminders and evaluates budget thresholds (refreshed on `AppState` `'active'`).
- `denied` (or `canAskAgain === false`): Member toggles remain saved and synced; `Home` prompt card stays hidden, `FamilyHub` renders inline denied banner inside `My alert preferences` with `Open Settings` (`Linking.openSettings()` with `try/catch` + error `Toast`), and OS scheduling cancels any remaining local reminders while in app banners (`LoanReminderBanner`, `BudgetAlertBanner`) remain active.

Loan reminder slot (`loan:<loanId>:<monthKey>:<stage>` for `stage` in `['before_3d', 'due_day']` across `currentWindow.monthKey` and `nextWindow.monthKey`):
- Absent -> `scheduled` (`osNotificationId != null`, `fireAtMs > nowMs`) when `billDueAlertsEnabled && permission === 'granted' && remainingPrincipalCents > 0 && paidInCycleCents === 0 && reminderDismissedMonth !== cycleMonthKey`.
- `scheduled` -> deleted (calling `cancelScheduledNotificationAsync(osNotificationId)` before deleting the SQLite row) when paid in cycle, paid off, dismissed for that `cycleMonthKey`, loan soft deleted, `billDueAlertsEnabled` turned off, permission revoked, `fireAtMs` or lock screen copy shifted (`loan.name`, `dueDayOfMonth`, or `budgetResetDay` edited), or `wipeLocalData()`.

Budget threshold slot (`budget:<categoryId>:<monthKey>:<stage>` for `stage` in `['warning_80', 'over_100']` in `selectedOffset === 0` when `limitCents > 0`):
- Initial baseline seed (`sync_state.bootstrapComplete === true && auth_session_state.budgetAlertBaselineSeededAtMs === null`): any category already at `>= 80%` or `>= 100%` writes `sentAtMs = nowMs` directly without calling `scheduleNotificationAsync`, then sets `budgetAlertBaselineSeededAtMs = nowMs`.
- Normal reconciliation (`budgetAlertBaselineSeededAtMs !== null`): when `alert80PctEnabled && permission === 'granted'`:
  - `spentCents >= limitCents` and `over_100` not recorded -> present immediate notification (`{ channelId: 'budget_alerts' }` on Android, `null` on iOS) for `over_100` before recording `sentAtMs` for both `over_100` and `warning_80`.
  - `spentCents * 5 >= limitCents * 4 && spentCents < limitCents` and `warning_80` not recorded -> present immediate notification for `warning_80` before recording `sentAtMs` for `warning_80`.
  - Existing `sentAtMs` rows remain in SQLite even if the budget is soft deleted or `alert80PctEnabled` is turned off later in the same `monthKey`.

**API surface**:

| Surface / File | Method / Kind | Key inputs | Key outputs | Auth / Guard | Key errors |
|---|---|---|---|---|---|
| `planNotificationActions` (`src/features/notifications/planner.ts`) | Pure planner function | `household`, `actorMember`, `loansWithCurrentAndNextPaidState`, `currentBudgets`, `existingRows`, `osScheduledIds`, `currentDate`, `nowMs`, `needsBootstrapSeed` | `{ toCancelOsIds, toDeleteRowIds, toScheduleLoans, toNotifyBudgets, toSeedBudgets, staleRowIdsToPrune }` | None (pure calculation) | Invalid `budgetResetDay` skipped safely |
| `expoNotificationsAdapter` (`src/features/notifications/expo-adapter.ts`) | Native wrapper around `expo-notifications` | Channel definitions (`bill_reminders`, `budget_alerts`), `NotificationRequestInput`, `osNotificationId` | `initChannels()`, `getPermissionStatus()`, `requestPermission()`, `listScheduledIds()`, `scheduleAtTimestamp()`, `presentNow()`, `cancelById()`, `cancelAll()` | OS permission check; `setNotificationHandler` at root module scope | Native unavailable / Android exact alarm error returns typed disabled result |
| `notificationRepository` (`src/features/notifications/repository.ts`) | SQLite repository | `householdId`, rows, `osNotificationId`, `oldestKeptMonthKey`, `auth_session_state` flags | `Result<LocalNotificationStateRow[], StorageError>`, upsert/delete/prune/flag helpers | Active `householdId` | `STORAGE_ERROR`, `SQLITE_ERROR` |
| `reconcileLocalNotifications` (`src/features/notifications/reconciler.ts`) | Serialized async coordinator | `{ reason, currentDate? }` | `Result<ReconcileSummary, StorageError>` (`{ skippedReason, cancelledCount, scheduledCount, notifiedCount, seededCount, prunedCount }`) | Active `household` + signed in `actorMember`; single flight mutex + wipe epoch fence | Permission denied clears schedules cleanly; adapter errors logged, never thrown |
| `useNotificationDeepLink` (`src/features/notifications/deep-link.ts`) | Root navigation listener hook | `authStatus`, `householdId`, `tabsMounted`, `router`, `openQuickAddLoan` | Navigates to `/(tabs)/loans` (+ `openQuickAddLoan` or status `Toast`) or `/(tabs)/budgets` | Requires `authStatus === 'ready'`, `tabsMounted`, and matching `householdId`; filters `DEFAULT_ACTION_IDENTIFIER` | Stale/mismatched `householdId` payloads ignored; duplicate `request.identifier` ignored |
| `syncedReceiptDocSchema` (`src/features/sync/schemas.ts`), `receipts/repository.ts`, & `firestore.rules` | Sync & rules validation | Outgoing/incoming `receipts` document | Validated receipt metadata with `storagePath === null` | Active household member | `VALIDATION_ERROR`, `permission-denied` on non null `storagePath` |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Determine active actor & toggles | `actor.id`, `alert80PctEnabled`, `billDueAlertsEnabled` | SQLite `members` matching `useAuthStore.uid` (falling back to `auth_session_state.lastSignedInUid` when offline), `deletedAtMs IS NULL` |
| Compute loan cycle due dates (`current` and `next` cycle) | `cycleDueDate`, `nextCycleDueDate`, `before3dMs`, `dueDayMs` | `loans.dueDayOfMonth` + `households.budgetResetDay` + `toLocalCalendarDate(new Date())` via `resolveCycleDueDateInWindow()` for `currentWindow` and `nextWindow`; `before_3d` steps back 3 calendar days (`previousCalendarDate`) and constructs local `new Date(y, m - 1, d, 9, 0, 0, 0)` |
| Determine loan eligibility across both cycles | `remainingPrincipalCents`, `paidCurrentCycleCents`, `paidNextCycleCents`, `reminderDismissedMonth` | SQLite `loans` + active `transactions` (`type = 'loan_payment'`) queried over `currentWindow` and `nextWindow` bounds alongside `loans.reminderDismissedMonth` |
| Compute current period budget ratios | `spentCents`, `limitCents`, `categoryName`, `monthKey` | SQLite `budgets` (`limitCents > 0`) joined with active `categories` and `transactions` (`type = 'expense'`) in `getBudgetPeriodWindow(currentDate, budgetResetDay)` |
| Detect initial bootstrap vs normal reconcile | `needsBootstrapSeed` | SQLite `sync_state` (`bootstrapComplete === true`) paired with `auth_session_state.budgetAlertBaselineSeededAtMs === null` |
| Resolve tap target route & loan ID | `kind`, `targetId`, `householdId`, `requestIdentifier` | Embedded in `notification.request.content.data` (`{ householdId, kind, targetId }`) at schedule/present time and matched against active SQLite `householdId` and `loans` state |
| Enforce details only receipt sync | `storagePath === null` | Enforced in `syncedReceiptDocSchema` (`z.null()`), `receipts/repository.ts` (`z.null().optional()`), and `firestore.rules` (`data.storagePath == null`) |

**Key invariants**:
- Receipt photos (`localImageUri`) and raw OCR text (`ocrRawText`) never sync to Firestore or upload to Cloud Storage, and `receipts.storagePath` must equal `null` everywhere.
- `local_notification_state` is strictly local to the device, never enters `sync_outbox`, and is truncated synchronously in `truncateAllTables()` while OS notifications cancel asynchronously inside `wipeLocalData()` and `syncEngine` revocation.
- Every loan reminder schedules strictly for `fireAtMs > nowMs` at `9:00 AM` local device time (`before_3d` and `due_day` for current and next cycle) and never sends duplicate notifications for the same `(loanId, monthKey, stage)`, while sweeping any orphaned OS schedules via `getAllScheduledNotificationsAsync()`.
- Every budget threshold alert sends at most once per `(categoryId, monthKey, stage)` and suppresses `warning_80` when spending jumps straight to `over_100` in a single save or sync pull.
- Notification titles and bodies follow the exact privacy safe templates and never contain dollar figures, account numbers, or household balances.
- `reconcileLocalNotifications()` serializes concurrent triggers through an in memory promise chain and checks a monotonic wipe epoch before writing or scheduling so sign out never races with reconciliation.

**Security model**:
- **Tenant isolation and rules**: `firestore.rules` requires `data.storagePath == null` on all `receipts` writes and continues banning `localImageUri` and `ocrRawText`.
- **Cross account safety on shared devices**: `wipeLocalData()` and membership revocation cancel all scheduled OS notifications via `cancelAllScheduledNotificationsAsync()` and `truncateAllTables()` clears `local_notification_state` and `auth_session_state`; deep link handling validates `payload.householdId === activeHousehold.id` before navigating.
- **Lock screen privacy**: Notification copy exposes only loan names, category names, due timing, and percentage thresholds (`80%` or `100%`), omitting currency amounts and sensitive financial numbers.

**Configuration required**:
- `app.config.ts` and `package.json`: Reuse the `expo-notifications` plugin (`icon: './assets/images/android-icon-monochrome.png'`, `color: '#3B28CC'`, `enableRemoteNotifications: false`) and removed `@react-native-firebase/storage` dependency already frozen in Spec `0014`; Android `POST_NOTIFICATIONS` permission is configured by the plugin on Android 13+, and no new environment variables or secrets are needed.
- `firebase.json`: Remove the unused `emulators.storage` block (`port: 9199`).

**Critical test scenarios**:
- Happy path loan and budget notifications: Enabling `Bill due alert` and `80% budget alert` with granted permission schedules `before_3d` and `due_day` triggers at `9:00 AM` local time for `currentWindow` and `nextWindow`, cancels them on payment, dismissal, or loan rename (rescheduling updated copy), and fires one `warning_80` and one `over_100` alert on Android `budget_alerts` channel / iOS as expenses cross thresholds, verifies **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**.
- Jump straight to 100%, crash safe bootstrap seeding, DST `9:00 AM`, and past trigger skip: Jumping from 50% to 105% emits only `over_100` while marking `warning_80` recorded; first reconcile after `bootstrapComplete === true` silently stamps `budgetAlertBaselineSeededAtMs` without firing OS alerts even across `'bootstrapping'` -> `'ready'`; DST `9:00 AM` stays `09:00` local time; a loan due in 1 day skips `before_3d` (past `9:00 AM`) and schedules `due_day` plus `nextWindow`, verifies **AC-4**, **AC-5**, **AC-7**.
- Receipt `storagePath == null` enforcement, `12` table sync truncate, and wipe fence: `syncedReceiptDocSchema`, `receipts/repository.ts`, and Firestore Rules emulator tests reject any receipt payload with a non null `storagePath`, `localImageUri`, or `ocrRawText`; synchronous `truncateAllTables()` clears `12` tables without breaking unit tests while `wipeLocalData()` cancels OS notifications and aborts any overlapping `reconcileLocalNotifications()` via wipe epoch, verifies **AC-1**, **AC-2**, **AC-7**.
- Permission denied / `canAskAgain === false` fallback, `AppState` refresh, and cold start deep linking: Denying OS permission keeps `alert80PctEnabled` and `billDueAlertsEnabled` synced, shows the `Open Settings` card in `FamilyHub` (`>= 44pt`), refreshes status on `AppState` `'active'`, and cancels OS schedules; cold start and warm notification taps navigate only after `authStatus === 'ready'` and `(tabs)` mounts (ignoring mismatched `householdId` and showing a `Toast` if the loan is already paid off), verifies **AC-3**, **AC-8**, **AC-9**.

## Build plan

Ordered as vertical Tracer Bullet slices from storage/rules foundation through notification planner/adapter, app lifecycle/UI wiring, and automated tests:

1. **Tighten receipt details only contract and remove Storage emulator config**: Update `syncedReceiptDocSchema` (`storagePath: z.null()`) in `src/features/sync/schemas.ts`, `createReceiptInputSchema` and `updateReceiptInputSchema` in `src/features/receipts/repository.ts`, and `firestore.rules` (`data.storagePath == null`); update pre 0013 test fixture in `__tests__/features/sync/engine.test.ts`; remove `emulators.storage` from `firebase.json` (confirming Spec `0014` already removed `@react-native-firebase/storage` and configured `expo-notifications` in `package.json`, `app.config.ts`, and `jest.setup.ts`), satisfies **AC-1**, **AC-3**, **AC-9**.
2. **Add `local_notification_state`, extend `auth_session_state`, Drizzle migration, and wipe cleanup**: Add `localNotificationState` and the two nullable columns on `authSessionState` in `src/db/schema.ts`, generate the bundled Drizzle `.sql` migration in `drizzle/`, keep `truncateAllTables()` synchronous across `12` tables in `src/db/client.ts` (updating `__tests__/db/client.test.ts` and `__tests__/db/schema.test.ts`), and hook non failing OS `cancelAllScheduledNotificationsAsync()` into `wipeLocalData()` and `syncEngine` membership revocation via a wipe hook, satisfies **AC-2**.
3. **Build pure notification planner, SQLite repository, Expo adapter, and serialized reconciler**: Fix `resolveLoanCycleDueInfo` next cycle window math and add `paidNextCycleCents` query support in `src/features/loans/`; implement `planNotificationActions` (`src/features/notifications/planner.ts` with calendar `previousCalendarDate` + local `9:00 AM`, `warning_80` / `over_100` rules, bootstrap seeding, exact lock screen copy, orphan sweep, and `monthKey < oldestKeptMonthKey` pruning), `src/features/notifications/repository.ts`, `src/features/notifications/expo-adapter.ts` (channels `bill_reminders` and `budget_alerts`, `{ channelId: 'budget_alerts' }` on Android), and `reconcileLocalNotifications()` (`src/features/notifications/reconciler.ts` with single flight mutex and wipe epoch fence), satisfies **AC-4**, **AC-5**, **AC-6**, **AC-7**.
4. **Wire root handler, lifecycle triggers, deep links, and permission UI in `Home` and `FamilyHub`**: Register module scope `setNotificationHandler` and hook `reconcileLocalNotifications()` plus `useNotificationDeepLink` into `src/app/_layout.tsx` (auth ready boot, `AppState` `'active'` resume, `dataRevision` updates, cold/warm response deduplication after `(tabs)` mounts), add the dismissible permission card (`selectedOffset === 0`, below `SafeToSpendCard`, resolving `actor`) in `src/app/(tabs)/index.tsx`, and update `src/app/family-hub.tsx` + `src/features/family-hub/use-family-hub.ts` (async permission prompt, `canAskAgain === false` / `Open Settings` with error `Toast`, `AppState` `'active'` permission refresh, updated copy), satisfies **AC-3**, **AC-6**, **AC-7**, **AC-8**, **AC-9**.
5. **Automated verification suite (`Beta` tier)**: Add Jest unit tests (planner dates, month clamping, DST `9:00 AM`, deduplication, jump to 100%, crash safe bootstrap seeding, pruning, orphan sweep, privacy copy, loan rename reschedule), Firestore Security Rules emulator tests (`receipts.storagePath == null`), `sync` schema tests, `wipeLocalData()` + wipe epoch race tests, and RNTL / mocked `expo-notifications` UI and cold/warm deep link tests, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**, **AC-9**.

## Consequences

**Positive**:
- Enforces the strict receipt photo privacy boundary across client repositories, sync schemas, and Firestore Security Rules while trimming unused Firebase Storage native code from mobile builds.
- Delivers reliable offline loan due reminders and budget threshold alerts on the free Spark plan with zero server push infrastructure or FCM token storage.
- Prevents duplicate alerts across family sync pulls, join bootstraps, DST transitions, and shared device sign outs through one serialized reconciler, wipe epoch fence, and local SQLite ledger.

**Negative / tradeoffs**:
- Spec `0014` (`Native dependency freeze & OTA updates`) already removed `@react-native-firebase/storage` from `package.json` and froze `expo-notifications` in `app.config.ts` and `jest.setup.ts`, so this feature ships over the air via `eas update` without another native binary rebuild once Spec `0014`'s EAS build is installed.
- Budget threshold notifications from another family member's spending fire when the app wakes on foreground resume or syncs, rather than as background server pushes when force closed; on Android 14+, exact `9:00 AM` delivery is best effort under OS battery optimization.
- iOS limits local pending scheduled notifications to 64 slots (supporting up to 16 active unpaid loans at 4 slots each across current and next cycle), and keeping `receipts.storagePath` as a nullable SQLite column leaves one unused column in local SQLite to avoid a table rebuild migration.

**Neutral**:
- Spec `0011` (`FamilyHub`) alert preference copy (`"Notifications are not scheduled here."`) is replaced with local device reminder copy during `/develop`.
- Adding `local_notification_state` brings the SQLite schema count in `src/db/client.ts` from 11 tables to 12 tables.

## Follow-up

- [ ] Run `/develop` to implement this spec and update `docs/scope/scope.md` item 12 wording (`Receipt cloud storage & bill reminders` -> receipt details only sync & bill reminders) if desired.
- [ ] Connect the Expo plugin / MCP Server (`antigravity-plugins-partners/plugin/expo`) in your MCP / Plugins settings if you want live Expo docs and EAS build tools during implementation.
- [ ] Optional Agent Skills skipped during discovery: consider installing `zakariaf/reactnative-skills@local-notifications` or `khadinakbarlabs/expo-mobile-app-builder@add-expo-notifications` later if implementation needs extra `expo-notifications` conventions.
