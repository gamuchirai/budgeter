# 0011. Family Hub and household settings

**Date**: 2026-12-08
**Status**: In Progress

## Summary

Family Hub will replace the temporary household modal with the shared family summary, invite actions, settings, and personal alert preferences the product needs. It will reuse the current SQLite and Firebase model, so this feature adds no schema or backend.

Admins can share invites and safely edit household settings. Every member can compare the current period totals, while only the signed in member can change their own alert preferences.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Requirements

**User stories**:
- As a household member, I want to see each member's current period earned and spent totals so I can understand the family's contribution without opening the full ledger.
- As a household admin, I want to share the invite and change safe household settings so I can manage the household in one place.
- As a household member, I want to control my own alert preferences and see sync health so I know what the app will do with my data.

**Acceptance criteria**:
- **AC-1**: Family Hub shows the active household name, current budget period, active members, roles, and one Earned plus Spent value per member for that period. The values use `transactions.memberId`, count `income` as Earned, and count `expense` plus `loan_payment` as Spent.
- **AC-2**: If the current period contains totals for a removed member, Family Hub shows a `Former member` row. The active and former member rows reconcile to the household transaction totals for the period without counting soft deleted transactions.
- **AC-3**: Only an active admin can see and use Copy code and Share invite. Copy writes only the 6 character code. Share writes the code and the configured Hearth join link. User cancellation is silent, a real clipboard or share failure shows a Toast, and Family Hub remains open.
- **AC-4**: All active members can view base currency and budget reset day. Only an active admin sees the Edit settings action, which opens one bottom sheet with Cancel and Save. The form uses the existing curated currency list and integer reset days from 1 through 31.
- **AC-5**: Changing base currency is available only after a successful fresh pull. It is disabled and the household repository rejects the update when the pulled local state has any active transaction, budget, loan, or receipt, including a pending, in flight, or failed financial outbox item. A new or empty household can change currency. The guard is a client side safety check, not a distributed lock against two simultaneous remote writes. Changing reset day remains available offline and requires a clear warning that displayed periods and historical summaries will recalculate using the new boundary.
- **AC-6**: My alert preferences contains the `80% budget alert` and `Bill due alert` switches. Each switch saves only the signed in member's row, updates local SQLite and the outbox immediately, and keeps the old value when the local write fails. These switches store preferences only and do not request notification permission or schedule reminders in this slice.
- **AC-7**: Household settings and member preferences save offline through the existing local repositories and sync queue. A successful local save updates the UI and bumps `dataRevision`. Remote sync failure keeps the saved value visible, preserves Pending or Failed sync state, and exposes Retry Sync.
- **AC-8**: Household settings save as field level outbox patches, not whole household snapshots, so a reset day edit never resends an unchanged currency value. Concurrent edits keep the existing last write wins rule based on monotonic `updatedAtMs`. After pull or listener updates, Family Hub renders the remote winner. An equal `updatedAtMs` that is not an idempotent retry is rejected by the existing remote rule and surfaces as a sync failure.
- **AC-9**: Family Hub preserves the existing sync status, Retry Sync, and Sign Out behavior. Missing household, missing actor member, storage read failure, role denial, and invalid form values produce explicit inline or Toast feedback rather than an exception or a success shaped fallback.
- **AC-10**: Family Hub uses the existing `design.md`, token values, `Screen`, `Card`, `Avatar`, `Badge`, `Button`, Toast, and bottom sheet patterns. Copy, edit, switches, and account actions have accessible labels, at least 44 point touch targets, tabular money digits, 320 point viewport overflow safety, dynamic type support, and safe area clearance.

## Decision

**Chosen option**: Option 1: Fix the existing Family Hub in place

Extend the current `/family-hub` modal with a typed family hub query, focused controllers, and small UI pieces. Reuse the household and member repositories, period helper, transaction based summary query, sync engine, Firestore authorization, and current route.

Install the Expo compatible `expo-clipboard` package for the copy action. Use React Native's existing `Share.share` for the invite link and code.

**Implementation skills**: `expo-router` (`expo/skills`, `.agents/skills/expo-router/`) · `expo-design-system` (`expo/skills`, `.agents/skills/expo-design-system/`) · `styling-nativewind-v4-expo` (`tristanmanchester/agent-skills`, `.agents/skills/styling-nativewind-v4-expo/`)

## Feature design

**Data model sketch**:

No SQLite or Firestore schema changes are required. The household client update payload is made field partial at sync time so settings can be patched independently.

- `households`: existing `id`, `name`, `baseCurrency`, `budgetResetDay`, and `inviteCode`.
- `members`: existing `id`, `householdId`, `userId`, `displayName`, `avatarColor`, `role`, `alert80PctEnabled`, `billDueAlertsEnabled`, and `deletedAtMs`.
- `transactions`: existing `memberId`, `type`, `amountCents`, `occurredAtMs`, and `deletedAtMs`.
- `budgets`, `loans`, and `receipts`: existing active rows are used only by the financial history guard.
- `sync_outbox`: pending, in flight, or failed rows for `transaction`, `budget`, `loan`, or `receipt` are included by the financial history guard. Other entity types do not lock currency.

The derived `FamilyHubSnapshot` is not persisted. It combines the active household, signed in member, current period, member totals, financial history status, and sync values already owned by their feature stores.

**State transitions**:

Family Hub read state:
- `loading` -> `ready` when the household and actor queries and the period summary succeed.
- `loading` -> `empty_household` when no active household exists.
- `loading` -> `error` when SQLite or period calculation fails.
- `error` -> `loading` on Retry.
- `ready` -> `ready` on `dataRevision`, focus, pull to refresh, or a sync listener update.

Settings sheet state:
- `closed` -> `editing` when an admin selects Edit.
- `editing` -> `saving` on Save.
- `saving` -> `closed` when the repository write succeeds.
- `saving` -> `editing` when validation, authorization, or storage fails, preserving the entered values.

Preference switch state:
- `settled` -> `saving` when the signed in member toggles a preference.
- `saving` -> `settled` when the local repository transaction succeeds.
- `saving` -> `settled` with the prior value when the write fails.

**API surface**:

| Surface | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `getFamilyHubSnapshot` | Local query | signed in UID, device local date | `Result<FamilyHubSnapshot \| null, StorageError>`; `inviteCode` is omitted | Active local member | `NOT_FOUND`, `VALIDATION_ERROR`, `SQLITE_ERROR` |
| `getAdminInvite` | Local query | `householdId`, `actorMemberId` | `Result<{ inviteCode, joinUrl }, StorageError>` | Active admin, rechecked in the query | `FORBIDDEN`, `NOT_FOUND`, `SQLITE_ERROR` |
| `getHouseholdFinancialHistory` | Local query | `householdId` | `Result<{ hasFinancialHistory: boolean }, StorageError>` | Active household | `SQLITE_ERROR` |
| `updateHouseholdSettings` | Existing local repository action | `householdId`, `actorMemberId`, only changed setting fields | `Result<HouseholdRow, StorageError>` | Active admin, with history recheck for currency | `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `SQLITE_ERROR` |
| `updateMemberPreferences` | Existing local repository action | `householdId`, `actorMemberId`, target self, changed alert flag | `Result<MemberRow, StorageError>` | Target is self, also enforced in Firestore on sync | `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `SQLITE_ERROR` |
| `copyInviteCode` | Local clipboard action | `inviteCode` | typed result with no sensitive return value | Admin UI guard | Clipboard failure |
| `shareInvite` | React Native Share | `inviteCode`, `joinUrl` | resolved, cancelled, or failed result | Admin UI guard | Native share failure |
| `syncEngine.pullAndFlush` | Existing sync action | `householdId`, UID | Existing sync store state | Signed in member | Existing sync errors |
| `/family-hub` | Existing Expo Router modal | Active auth and local household | Family Hub screen | Auth guard plus local actor resolution | Explicit read and empty states |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Open Family Hub | Active household | First active local `households` row, scoped by the persisted one household per account contract |
| Open Family Hub | Signed in member and role | Firebase UID from `useAuthStore`, resolved through `getActiveMemberByUserId` |
| Render period label | Current budget period | Device local date from `toLocalCalendarDate(new Date())` and `getBudgetPeriodWindow` using `households.budgetResetDay` |
| Render period text | Month label and date range | `BudgetPeriod.label` and `rangeLabel` produced by the existing period helpers; a period with no totals still renders `formatCurrencyCents(0, baseCurrency)` |
| Render member totals | Earned and Spent by member | `getHouseholdPeriodSummary` from active transactions in the current half open period |
| Render former member totals | Former member label and totals | One row per distinct historical `memberId`; a known removed member uses `Former member` plus the stored name, while an unknown ID uses `Former member` |
| Format totals | Currency text | `formatCurrencyCents` using `households.baseCurrency` and integer minor units |
| Render role | Admin or Member | Active `members.role` |
| Copy invite | Six character code | `getAdminInvite`; never included in the member snapshot |
| Share invite | Join link and content | `getAuthLinkOrigin()` plus `/join/<inviteCode>` from the same admin query; canonical message is `Join our family on Hearth. Use invite code <code> or open <url>.` |
| Detect share cancellation | Cancelled native action | React Native `Share` returning `action` equal to `Share.dismissedAction` |
| Guard currency edit | Whether financial history exists and whether a fresh pull succeeded | Active transactions, budgets, loans, and receipts plus pending, in flight, or failed financial `sync_outbox` rows, after `syncEngine.pullAndFlush` |
| Edit currency | Currency choices | A shared `CURATED_CURRENCIES` constant moved from onboarding and reused by Family Hub; formatting and decimals come from `src/lib/currency.ts` |
| Edit reset day | Allowed integer values | `1` through `31`; the period helper clamps month end boundaries |
| Explain reset impact | Period recalc warning | Static copy triggered when the draft reset day differs from the saved value |
| Save household settings | Saved settings and `updatedAtMs` | `updateHouseholdSettings`, with actor admin validation and monotonic timestamp logic |
| Save alert preference | New preference value | `updateMemberPreferences`, where actor and target must be the same active member |
| Save result refresh | Current UI data | `bumpDataRevision()` after a successful local repository write |
| Sync state | Pending, failed, last sync, error, Retry | Existing `useSyncStore` and `syncEngine` |
| Sign out | Wipe and route | Existing `wipeAndSignOut` auth action |
| Missing household | Empty state | `null` household result renders No active household found with Close |
| Missing actor or role denial | Inline or Toast error | `FORBIDDEN` stays inline in a form; actor lookup denial closes the edit path and shows an error Toast |
| Storage failure | Retryable page error | Typed `SQLITE_ERROR` renders the Family Hub error card with Retry |
| Invalid settings input | Field error | Zod validation message renders inline and preserves the draft |

**Key invariants**:
- Family Hub never writes data through component local state alone. Every write goes through an existing typed repository that returns `Result<T, StorageError>`.
- All queries scope to the active `householdId`, and all displayed transaction totals exclude `deletedAtMs` rows.
- Base currency may change only when a fresh pull succeeded and `hasFinancialHistory` is false, rechecked inside `updateHouseholdSettings`. Changing currency never converts or reinterprets existing amounts. This is a local client safeguard, not an atomic guarantee against a simultaneous unseen write from another device.
- Budget reset day remains an integer from 1 through 31. Changing it intentionally recalculates all displayed periods from the new boundary.
- The current member may update only their own `alert80PctEnabled` and `billDueAlertsEnabled`.
- Only an active admin may copy, view, or share the household invite code. Member snapshots omit it, and `getAdminInvite` rechecks the role.
- Only an active admin may update `baseCurrency` and `budgetResetDay`.
- Settings and preferences use the existing sync outbox, monotonic `updatedAtMs`, and last write wins merge. No second queue or conflict store is created.
- A household save queues only the changed fields plus `updatedAtMs` and `deletedAtMs`. It never resends an unchanged stale field from the other setting.
- Invite codes, member financial totals, names, notes, and raw errors are not included in action log event payloads.
- Money remains integer minor units through the query and is formatted only at the display edge.

**Security model**:

- The feature is private to the active household tenant. It renders no public membership or financial data.
- Existing Firebase Auth, `users/{uid}`, active member records, and Firestore rules remain the authority for remote access.
- Local role checks in repositories protect the offline edit path before sync. Firestore rules enforce the same admin and self restrictions remotely.
- Invite code exposure is limited to an admin only query, because a valid code grants household membership. Hiding controls without redacting the snapshot is not sufficient.
- All members may compare household member totals, but only the signed in member may edit personal preferences.
- No new regulated data category, secret, permission, or remote API is introduced.

**Configuration required**:
- Add `expo-clipboard` through Expo's package installer so the installed version matches Expo SDK 58.
- No new environment variables or credentials are required.

**Critical test scenarios**:
- Happy path: an admin with two active members and one former member opens Family Hub, sees current period Earned and Spent totals that reconcile to transactions, and sees the former member row, verifies **AC-1**, **AC-2**.
- Invite path: an admin copies the six character code and shares the code plus join link. A member sees no invite controls. Cancellation shows no error, and a failed clipboard action shows a Toast while the screen stays open, verifies **AC-3**, **AC-9**.
- Safe setting path: an empty household can change base currency and reset day offline. Save updates SQLite, queues one outbox update, changes the visible period, and shows a pending sync state, verifies **AC-4**, **AC-5**, **AC-7**.
- Blocked currency path: after a fresh pull, any active transaction, budget, loan, receipt, or pending, in flight, or failed financial outbox item disables and rejects currency change while leaving reset day editable. A failed pull also leaves currency editing closed, verifies **AC-5**.
- Preference path: a member toggles each alert, sees the local value immediately, survives a reload, and sync failure does not undo the saved preference, verifies **AC-6**, **AC-7**, **AC-9**.
- Conflict path: two admins save reset day while offline. The higher monotonic `updatedAtMs` wins, the listener updates Family Hub, and no custom conflict store is created, verifies **AC-7**, **AC-8**.
- Permission path: a member cannot see edit or invite actions, a non actor cannot update another member's preference, and local or remote denial renders an explicit error, verifies **AC-3**, **AC-4**, **AC-6**, **AC-9**.
- UI path: Family Hub and its sheet remain readable at 320 points, large text, and Android or iOS safe area extremes with every interactive target at least 44 points, verifies **AC-10**.

## Build plan

1. [x] Add the Family Hub query and controller as the first Tracer Bullet slice. Reuse the current period and household summary query, resolve the signed in actor, compute financial history, shape explicit loading and error results, and retain the existing route. Satisfies **AC-1**, **AC-2**, **AC-9**.
2. [x] Replace the temporary member and household cards with the confirmed section order, current period totals, role badges, former member row, and read only setting values using existing shared UI pieces. Add focused rendering tests for empty, error, zero total, and 320 point states. Satisfies **AC-1**, **AC-2**, **AC-9**, **AC-10**.
3. [x] Add admin only invite actions with `expo-clipboard`, existing `Share.share`, the configured join URL, typed cancellation and failure handling, and Toast feedback. Satisfies **AC-3**, **AC-9**, **AC-10**.
4. [x] Add the admin settings bottom sheet. Move the curated currency list to a shared constant, require a fresh pull before currency edit, apply the financial history guard in both the UI and `updateHouseholdSettings`, show reset day impact warning, make the household sync payload field partial, save through the repository, and bump `dataRevision` after a local save. Satisfies **AC-4**, **AC-5**, **AC-7**, **AC-8**, **AC-9**, **AC-10**.
5. [x] Add My alert preferences using `updateMemberPreferences`, immediate local save, rollback on local failure, and the existing sync queue. Keep delivery out of this slice. Satisfies **AC-6**, **AC-7**, **AC-8**, **AC-9**, **AC-10**.
6. [x] Finish the slice with sync retry, sign out, permission guards, action feedback, accessibility checks, repository and query edge tests, RNTL coverage, and lint plus typecheck validation. Satisfies **AC-3** through **AC-10**.

## Consequences

**Positive**:
- The feature stays small because the household, member, outbox, auth, and sync foundations already exist.
- The Family Hub can work offline immediately and stay consistent with every other write path.
- Blocking currency changes after financial history begins prevents silent corruption of money meaning.
- Existing and former member totals reconcile to the ledger without storing duplicate rollups.

**Negative / tradeoffs**:
- Base currency cannot be corrected after any financial history exists, even when the original onboarding choice was a mistake.
- Reset day changes intentionally recalculate historical period summaries, so past period totals can move after Save.
- A new package is added for one small clipboard action.
- Last write wins avoids a conflict workflow but means a losing offline edit disappears after sync. Equal remote timestamps are rejected rather than resolved by a separate tie breaker.
- The currency history rule is a local safety check after a fresh sync, not a distributed database invariant. A separate remote counter or transaction would be required before simultaneous cross device writes can be blocked atomically.

**Neutral**:
- No schema migration, backend endpoint, Cloud Function, or notification permission is added.
- The alert switches become durable preferences now. Slice 7 can consume them later when reminder delivery is built.
- Discovery found no clipboard specific Agent Skill or MCP server. The general Expo skill candidates were not selected.

## Follow-up

- [ ] Record the `expo-clipboard` Agent Skill discovery decline during `/sync` so later workflows do not repeat the same offer.

