# Verify: Family Hub and household settings · spec 0011 · updated 2026-12-08
_Steps derived from spec 0011 acceptance criteria and value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Open Family Hub as an active member with two active members and one removed member -> expect household name, current period, roles, Earned and Spent for each active member, and one `Former member` row -> AC-1, AC-2
- [ ] Compare Family Hub member totals with transactions in the current period -> expect the rows to sum to household income and outflow while excluding soft deleted transactions -> AC-1, AC-2
- [ ] Add two removed IDs with current period transactions -> expect one reconciled `Former member` row per distinct member ID, with known names retained and unknown IDs labeled `Former member` -> AC-2
- [ ] Sign in as a regular member -> expect no invite controls and no Edit settings action, with household values visible read only -> AC-3, AC-4, AC-9
- [ ] Inspect the member snapshot -> expect `inviteCode` to be absent and an admin role check required by `getAdminInvite` -> AC-3
- [ ] Sign in as an admin and tap Copy -> expect only the six character code on the clipboard and a short success Toast -> AC-3
- [ ] Share an invite, then cancel the native share sheet -> expect no error Toast. Force a clipboard or share failure -> expect an error Toast and the Family Hub stays open -> AC-3, AC-9
- [ ] Add no financial records, open Edit settings, select a new reset day, then save offline -> expect the local value, current period, and Pending sync state to update -> AC-4, AC-5, AC-7
- [ ] After reconnecting, select a currency change -> expect one successful fresh pull before the form becomes available. Save the reset day while offline without allowing the currency picker -> AC-4, AC-5, AC-7
- [ ] Add an active transaction, budget, loan, or receipt, including pending, in flight, and failed outbox variants -> expect the base currency picker and repository action to reject the change while reset day remains editable -> AC-5
- [ ] Save only reset day while a different process has newer currency data -> expect the outbox payload to contain reset day plus timestamps, not an unchanged currency snapshot -> AC-8
- [ ] Change reset day with existing history -> expect an impact warning before Save and recalculated period labels after Save -> AC-5, AC-7
- [ ] Toggle both alert preferences, reload Family Hub, and then force a sync failure -> expect the saved values to remain and Retry Sync to stay available -> AC-6, AC-7, AC-9
- [ ] Make two admins edit different settings with skewed timestamps, then sync -> expect the higher `updatedAtMs` household write to win. Repeat with equal timestamps and a different outbox ID -> expect rejection as a sync failure, not a silent tie breaker -> AC-8
- [ ] Attempt to update another member's preferences from a test fixture -> expect `FORBIDDEN` without a local change or outbox row -> AC-6, AC-9
- [ ] Simulate storage read failure, missing active member, and missing household -> expect explicit Retry, sign in, or Close states with no uncaught exception -> AC-9
- [ ] Check 320 point width, 200 percent text size, long member names, light and dark mode, iOS and Android safe areas, copy and share labels, switch labels, Toast announcements, tabular money digits, and all interactive controls -> expect dynamic type, no clipping, and at least 44 point targets -> AC-10

## Commands
- [ ] `npm run lint` -> passes with zero errors -> AC-10
- [ ] `npm run typecheck` -> passes with zero errors -> AC-10
- [ ] `npx jest __tests__/features/family-hub/ __tests__/app/family-hub.test.tsx __tests__/features/households/ __tests__/features/members/` -> all unit and RNTL tests pass -> AC-1 to AC-10

## Acceptance-criteria coverage
- AC-1 and AC-2 covered by query and member row checks · AC-3 covered by role, copy, share, cancellation, and failure checks · AC-4 and AC-5 covered by the settings sheet and financial history guard · AC-6 covered by self only preference persistence · AC-7 and AC-8 covered by offline save, outbox, and merge behavior · AC-9 covered by auth, storage, and failure states · AC-10 covered by viewport, safe area, accessibility, lint, typecheck, and RNTL checks

## Build run additions

- [ ] Open Family Hub before, on, and after each reset boundary in a month end case -> expect period values to come from the device local calendar and clamped reset day -> AC-1, AC-4
- [ ] Format zero, earned, spent, and reset day values with more than one curated currency -> expect `formatCurrencyCents` and tabular digits at the display edge -> AC-1
- [ ] Force a successful pull followed by financial history discovery -> expect currency editing to remain disabled even though sync succeeded -> AC-5
- [ ] Change only reset day and inspect the outbox JSON -> expect the payload to omit `baseCurrency`; repeat for a currency only edit in an empty household -> AC-7, AC-8
- [ ] Force a local preference repository failure -> expect the prior switch value, an explicit Toast, and no `dataRevision` bump -> AC-6, AC-9
- [ ] Exercise Retry Sync and Sign Out from Family Hub -> expect the existing sync and auth paths to run without duplicate state ownership -> AC-9
- [ ] Render loading, error, empty, populated, former member, and 320 point narrow states -> expect no missing or overflowed control -> AC-9, AC-10
- [ ] `npx jest --runInBand` -> all mobile suites pass -> AC-1 to AC-10
- [ ] `npx expo export --platform android` -> the Android bundle completes for the current EAS development build -> AC-10
