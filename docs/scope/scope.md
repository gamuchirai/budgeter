# Scope: Hearth (Family Finance & Fast Capture)

A mobile family budgeting and expense capture app designed for under 5 second transaction entry and receipt scanning.

**Build approach:** Tracer Bullet (vertical slices through storage, logic, API, and UI so every piece runs end to end).
**Workflow:** Beta (after `/develop`, run `/check verify` then `/test`). The project default level of rigor. `/architect` is the recommended first stop for a feature with a real decision, but skippable when you already know the build. Any feature can carry its own tag (e.g. `· GA`) to do more or less.

_These are recommendations to keep your build orderly, not requirements. Skip anything that does not fit: if you already know how to build a feature, use `/develop` and skip `/architect`. You decide when a feature is `done`._

## At a glance

| # | Feature | Phase | Status |
|---|---|---|---|
| 1 | Stack & architecture | Foundation | in-progress |
| 2 | Coding standards & tooling | Foundation | planned |
| 3 | Data model & local sync | Foundation | in-progress |
| 4 | Design system & UI foundation | Foundation | in-progress |
| 14 | Native dependency freeze & OTA updates | Foundation | done |
| 5 | Authentication & household onboarding | Slice 1 | in-progress |
| 6 | Navigation shell & home dashboard | Slice 1 | in-progress |
| 7 | Quick add sheet & activity ledger | Slice 2 | in-progress |
| 8 | Monthly budgets & alerts | Slice 3 | in-progress |
| 9 | Loans tracker & payment logging | Slice 4 | in-progress |
| 13 | UI refinement & demo parity | Slice 4b | in-progress |
| 10 | Receipt OCR & parser proxy | Slice 5 | in-progress |
| 11 | Family hub & household settings | Slice 6 | in-progress |
| 12 | Receipt cloud storage & bill reminders | Slice 7 | in-progress |
| 15 | Envelope budgeting & salary splitting | Slice 8 | in-progress |
| 16 | Envelopes first UI & logic | Slice 8 | in-progress |
| 17 | UI aesthetic refresh & top bars | Slice 9 | in-progress |
| 18 | Home balance card & quick actions | Slice 9 | in-progress |
| 19 | More quick actions & Analytics | Slice 9 | in-progress |

## Foundations

### 1. Stack & architecture · in-progress
Decide the mobile runtime, cloud backend, auth, styling system, and offline sync stack, then scaffold a runnable development build.
**Done when:** the stack decision is captured in a spec and the empty app boots in a custom development build with lint and typecheck passing.
- [x] Decide the stack (spec): `/architect stack & architecture`
- [x] Scaffold from the decision: `/develop stack & architecture`
- [x] Smoke check it runs: `/test`
Spec [0001](../specs/0001-stack-architecture/index.md) · code in `apps/mobile`, `functions/`

### 2. Coding standards & tooling
Capture project conventions and install formatting, linting, and commit checks from the real scaffolded project.
**Done when:** root `AGENTS.md` reflects the real stack, and lint, format, and typecheck commands run clean.
- [x] Capture conventions + tooling choices: `/audit`

### 3. Data model & local sync · in-progress
Define core entities (households, members, categories, budgets, loans, transactions, receipts, line items), integer money units, and the local cache plus outbox sync contract.
**Done when:** local and remote schemas support offline writes, idempotent sync, and household access rules without breaking migrations.
- [x] Design it (spec): `/architect data model & local sync`
- [x] Build it: `/develop data model & local sync`
  - [x] Client init, Drizzle SQLite schema, migrations, and wipe helper (AC-1, AC-2, AC-3, AC-8)
  - [x] Cloud Functions household callables & Firestore Security Rules (AC-9, AC-10)
  - [x] Typed local repositories, outbox enqueueing, and dynamic period and loan queries (AC-2, AC-7)
  - [x] Sync engine, poison pill isolation, per collection cursors, listeners, and `useSyncStore` (AC-3, AC-4, AC-5, AC-6, AC-8)
  - [x] Replace Cloud Functions household callables with client Firestore transactions and updated `firestore.rules` for Spark plan (AC-9, AC-10)
- [x] Verify it: `/check verify data model & local sync`
- [x] Test it: `/test data model & local sync`
Spec [0003](../specs/0003-data-model-local-sync/index.md) · code in `src/`, `drizzle/`, `functions/`, `firestore.rules`

### 4. Design system & UI foundation · in-progress
Translate all visual tokens from `Hearth - Family Finance Prototype.html` (palette, typography scale, tabular figures, spacing, radii, shadows, and glass bar) into reusable theme tokens and base UI primitives.
**Done when:** `design.md` records every token and base components render crisply with 44pt minimum touch targets and tabular numbers.
- [x] Design it (spec): `/architect design system & UI foundation`
- [x] Build it: /develop design system & UI foundation
  - [x] Document tokens in `design.md`, install fonts and icon packages, and wire the JSON/TypeScript token bridge (AC-1, AC-2, AC-8)
  - [x] Stand up local font loading with 2000ms fallback, core primitives, and the dev showcase route (AC-3, AC-4, AC-6, AC-9)
  - [x] Build interactive input, selection, glass bar, gradient hero, progress, and toast primitives (AC-5, AC-6, AC-7, AC-8)
  - [x] Add Jest mocks and RNTL tests for tokens, touch targets, tabular digits, and platform fallbacks (AC-2 to AC-9)
- [ ] Verify it: /check verify design system & UI foundation
- [x] Test it: /test design system & UI foundation
Spec [0002](../specs/0002-design-system-ui-foundation/index.md) · code in `design.md`, `src/theme/`, `src/components/ui/`, `src/app/`

### 14. Native dependency freeze & OTA updates · done
Freeze all remaining native dependencies from Specs `0012` and `0013` plus `expo-updates`, `@react-native-firebase/crashlytics`, and `expo-haptics` into one EAS binary with OTA update channels, sanitized Crashlytics release logging, and `FamilyHub` version readout.
**Done when:** all planned native packages and plugins are configured in `package.json`, `app.config.ts`, `eas.json`, and `firebase.json`, Crashlytics release forwarding and `FamilyHub` update readout are wired, and `lint`, `typecheck`, `jest`, and `expo-doctor` pass cleanly before your single EAS build.
- [x] Design it (spec): `/architect native dependency freeze & OTA updates`
- [x] Build it: `/develop native dependency freeze & OTA updates`
  - [x] Install consolidated native packages, remove `@react-native-firebase/storage`, update `app.config.ts`, `eas.json`, `firebase.json`, and `jest.setup.ts` mocks (AC-1 to AC-4, AC-6)
  - [x] Wire `src/lib/crashlytics.ts` modular adapter and expanded PII scrubbing in `src/lib/logger.ts` with Jest tests (AC-4, AC-6)
  - [x] Add `src/features/updates/info.ts`, `FamilyHub` version/update footer, RNTL tests, and pass `lint`, `typecheck`, `jest`, and `expo-doctor` (AC-5, AC-6)
- [x] Verify it: `/check verify native dependency freeze & OTA updates`
- [x] Test it: `/test native dependency freeze & OTA updates`
Spec [0014](../specs/0014-ota-updates-native-dependency-lock/index.md) · code in `package.json`, `app.config.ts`, `eas.json`, `firebase.json`, `src/`

## Slice 1: Walking skeleton & home loop

### 5. Authentication & household onboarding · in-progress · GA
Allow family members to sign in without passwords, create a new household, or join an existing household using a 6 character invite code or deep link.
**Done when:** a user can sign in, create or join a household, persist their session across restarts, and access only their household records.
- [x] Design it (spec): `/architect authentication & household onboarding`
- [x] Build it: `/develop authentication & household onboarding`
  - [x] Local auth session table, migration, and sync revocation hook (AC-2, AC-4, AC-7, AC-10)
  - [x] Per UID join rate limiting in Cloud Functions and Firestore rules (AC-9)
  - [x] Auth service, typed `onCall` client, and auth store boot sequence (AC-1, AC-2, AC-4, AC-6, AC-8, AC-10)
  - [x] Firebase Hosting redirects, deep link routes, onboarding screens, and tests (AC-1 to AC-8, AC-10)
  - [x] Client side Firestore household transactions (`household-tx.ts`), `firestore.rules` emulator tests, and `useAuthStore` Spark plan migration (AC-1, AC-6, AC-8, AC-9)
- [ ] Verify it: `/check verify authentication & household onboarding`
- [x] Test it: `/test authentication & household onboarding`
- [ ] Review it (fresh model): `/check review authentication & household onboarding`
- [ ] Document it: `/document authentication & household onboarding`
Spec [0004](../specs/0004-auth-household-onboarding/index.md) · code in `src/`, `drizzle/`, `functions/`, `hosting/`, `firestore.rules`

### 6. Navigation shell & home dashboard · in-progress
Build the 4 tab bottom bar (`Home`, `Budgets`, `Loans`, `Activity`) with the centered elevated `+` button and wire the `Home` screen to live household totals.
**Done when:** `Home` displays real safe to spend progress, income and expense summary pills, month switcher, and recent family activity with zero placeholder totals.
- [x] Design it (spec): `/architect navigation shell & home dashboard`
- [x] Build it: `/develop navigation shell & home dashboard`
  - [x] Shared currency and period helpers with reset days `1..31`, month end clamping, local calendar labels, Home snapshot, loan reminder, and revision hooks (AC-2, AC-3, AC-4, AC-5, AC-6, AC-8)
  - [x] Expo Router `(tabs)` shell with the Spec `0004` auth guard, `HearthTabBar` on `GlassBar` with floating `+` FAB, and placeholder tabs (AC-1, AC-7, AC-8)
  - [x] `Home` dashboard with the shared period picker, preview sheet, explicit invalid setting state, and temporary `FamilyHub` modal (AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8)
  - [x] Unit and RNTL tests for clamped periods, daylight saving labels, invalid sync data, spending totals, navigation shell, `Home`, and `FamilyHub` (AC-1 to AC-8)
- [ ] Verify it: `/check verify navigation shell & home dashboard`
- [x] Test it: `/test navigation shell & home dashboard`
Spec [0005](../specs/0005-navigation-shell-home-dashboard/index.md)

## Slice 2: Quick add & activity ledger

### 7. Quick add sheet & activity ledger · in-progress
Implement the global Quick Add bottom sheet (`Expense` and `Income` modes, custom keypad, quick chips, category or source chips, member picker) and the searchable, filterable `Activity` feed.
**Done when:** any member can log an expense or income in under 5 seconds (even offline) and immediately search or filter it by type, receipt status, or family member in `Activity`.
- [x] Design it (spec): `/architect quick add sheet & activity ledger`
- [x] Build it: `/develop quick add sheet & activity ledger`
  - [x] Pure keypad and date helpers, household context, hardened `updateTransaction`, Activity queries, and store state (AC-1 to AC-8)
  - [x] Root `BottomSheetModalProvider`, `Toast`, `QuickAddSheet`, and `DatePickerSheet` replacing the Quick Add stub (AC-1 to AC-4, AC-8)
  - [x] Unified `TransactionDetailSheet` with receipt summary, edit handoff, inline delete, and Home `Recent` wiring (AC-1, AC-4, AC-7, AC-8)
  - [x] `Activity` tab with debounced search, filters, `MemberFilterSheet`, and paginated grouped list (AC-5 to AC-8)
  - [x] Jest unit tests and RNTL component tests for helpers, queries, sheets, and `Activity` (AC-1 to AC-8)
- [ ] Verify it: `/check verify quick add sheet & activity ledger`
- [x] Test it: `/test quick add sheet & activity ledger`
Spec [0006](../specs/0006-quick-add-activity-ledger/index.md) · code in `src/`

## Slice 3: Monthly budgets

### 8. Monthly budgets & alerts · in-progress
Add per category spending caps, color coded progress bars (healthy under 80%, amber 80% to 99%, coral at or over 100%), remaining or over budget labels, and budget CRUD.
**Done when:** users can create, edit, and delete monthly category budgets and see real time progress rollups across all household members.
- [x] Design it (spec): `/architect monthly budgets & alerts`
- [x] Build it: `/develop monthly budgets & alerts`
  - [x] `budget_alert_dismissals` table, Drizzle migration, `Badge` tokens, sync `createdAtMs` merge, and `firestore.rules` restore (AC-1, AC-10)
  - [x] Shared currency and period helpers, restorable `upsertBudget`, `copyBudgetsFromPreviousMonth`, `createCategory`, and alert dismissal (AC-1 to AC-5, AC-7 to AC-9)
  - [x] Store updates, sync `onDataChanged`, snapshot queries, and `useBudgetsDashboard` controller (AC-2 to AC-7)
  - [x] Shared `PeriodPickerSheet`, `Budgets` tab screen, alert banner, unbudgeted section, and sequential CRUD modals (AC-2 to AC-10)
  - [x] Jest unit tests, Firestore Rules emulator tests, and RNTL component tests (AC-1 to AC-10)
- [ ] Verify it: `/check verify monthly budgets & alerts`
- [ ] Test it: `/test monthly budgets & alerts`
Spec [0007](../specs/0007-monthly-budgets-alerts/index.md) · code in `src/`, `drizzle/`, `functions/`, `firestore.rules`

## Slice 4: Loans tracker

### 9. Loans tracker & payment logging · in-progress
Add the `Loans & Debt` screen with remaining principal, payoff percentage, `Due soon` badges, the dismissible `Home` reminder banner, and `Log Payment` prefilling Quick Add in `Loan Payment` mode.
**Done when:** logging a scheduled or extra principal loan payment reduces remaining principal, updates payoff progress, clears the reminder banner, and records the payment in `Activity`.
- [x] Design it (spec): `/architect loans tracker & payment logging`
- [x] Build it: `/develop loans tracker & payment logging`
  - [x] Danger `Badge` token, hardened loan repository bounds, pure payoff/due helpers, and loan snapshot queries (AC-1 to AC-4, AC-8)
  - [x] Store `Loan Payment` mode and global `Toast`, loan write actions, and `QuickAddSheet` `Loan Payment` segment (AC-5 to AC-8)
  - [x] `Loans & Debt` screen, `useLoansDashboard`, summary and loan cards, `LoanFormModal`, and `LoanDetailSheet` (AC-1 to AC-4, AC-7, AC-8)
  - [x] Jest unit tests and RNTL component tests for loan math, queries, sheets, and `QuickAddSheet` loan mode (AC-1 to AC-8)
- [ ] Verify it: `/check verify loans tracker & payment logging`
- [ ] Test it: `/test loans tracker & payment logging`
Spec [0008](../specs/0008-loans-tracker-payment-logging/index.md) · code in `src/`, `design.md`

## Slice 4b: UI refinement & demo parity

### 13. UI refinement & demo parity · in-progress
Audit safe area zones, layout, spacing, and the elevated `+` FAB across all built screens and sheets, bringing visual parity with `Hearth - Family Finance Prototype.html`.
**Done when:** every built screen respects device safe area insets (notch, status bar, home indicator, and bottom bar clearance) and matches `Hearth - Family Finance Prototype.html` in layout, spacing, and FAB geometry.
- [x] Design it (spec): `/architect ui refinement & demo parity`
- [x] Build it: `/develop ui refinement & demo parity`
  - [x] Shared navigation clearance, glass bar floor, FAB geometry, and header sizing (AC-1 to AC-4)
  - [x] Apply clearance and token spacing across tabs and FamilyHub (AC-1, AC-4, AC-6)
  - [x] Apply safe areas and keyboard reachability to overlays and routes (AC-5, AC-6)
  - [x] Add responsive layout and inset tests across iOS and Android (AC-1 to AC-6)
- [ ] Verify it: `/check verify ui refinement & demo parity`
- [x] Test it: `/test ui refinement & demo parity`
Spec [0010](../specs/0010-ui-refinement-demo-parity/index.md) · code in `src/`, `design.md`

## Slice 5: Receipt OCR & parser proxy

### 10. Receipt OCR & parser proxy · in-progress · GA
Add the conditional `Scan receipt` trigger on `Expense` mode, camera viewfinder overlay, offline text extraction with row clustering and local PII redaction, secure backend text parsing proxy with strict JSON output, offline regex fallback, auto filled fields, and receipt viewer.
**Done when:** scanning a receipt fills merchant, date, category, total, and line items into the Expense sheet with zero API keys in the app bundle, zero unredacted card/phone PII sent over the network, and graceful fallback when offline or rate limited.
- [x] Design it (spec): `/architect receipt ocr & parser proxy`
- [x] Build it: `/develop receipt ocr & parser proxy`
  - [x] Install Expo image packages, add dark viewfinder tokens, and build pure OCR clustering, PII redaction, and regex fallback pipelines (AC-3, AC-5, AC-7, AC-9)
  - [x] Implement authenticated `POST /parseReceipt` Cloud Function with Gemini primary/fallback, tumbling `parseRateLimits` quota, and `firestore.rules` lock (AC-4)
  - [x] Build container safe local receipt file lifecycle, atomic `attachOrReplaceReceipt`, `syncEngine` conflict/cleanup handling, and parser client (AC-2, AC-3, AC-4, AC-5, AC-7)
  - [x] Build `ReceiptScannerModal`, `QuickAddSheet` scan prefill and currency guard, and `TransactionDetailSheet` `ReceiptViewerSheet` (AC-1 to AC-3, AC-5 to AC-9)
  - [x] Add unit, Cloud Functions, Firestore Rules, sync conflict, and RNTL component tests (`GA` tier) (AC-1 to AC-9)
- [x] Verify it: `/check verify receipt ocr & parser proxy`
- [x] Test it: `/test receipt ocr & parser proxy`
- [ ] Review it (fresh model): `/check review receipt ocr & parser proxy`
- [ ] Document it: `/document receipt ocr & parser proxy`
Spec [0012](../specs/0012-receipt-ocr-parser-proxy/index.md) · code in `src/features/receipts/`, `src/features/transactions/components/`, `src/features/sync/engine.ts`, `functions/src/receipts/`, `firestore.rules`

## Slice 6: Family hub & household settings

### 11. Family hub & household settings · in-progress
Connect the top right avatar stack on `Home` to `Family Hub`, displaying per member earned/spent totals, roles, invite code sharing, single base currency selection, budget reset day, and alert toggles.
**Done when:** admins can copy or share household invite codes, switch the household currency or reset day, and save notification preferences synced across their session.
- [x] Design it (spec): `/architect family hub & household settings`
- [x] Build it: `/develop family hub & household settings`
  - [x] Replace the temporary Family Hub with current period member totals and explicit read states (AC-1, AC-2, AC-9, AC-10)
  - [x] Add admin invite actions and guarded household settings (AC-3 to AC-5, AC-7 to AC-10)
  - [x] Add self only alert preferences and preserve offline sync behavior (AC-6 to AC-10)
  - [x] Add repository, query, UI, accessibility, and failure coverage (AC-1 to AC-10)
- [ ] Verify it: `/check verify family hub & household settings`
- [x] Test it: `/test family hub & household settings`
Spec [0011](../specs/0011-family-hub-household-settings/index.md) · code in `src/`

## Slice 7: Receipt cloud storage & reminders

### 12. Receipt cloud storage & bill reminders · in-progress
Sync compressed receipt thumbnails to private household cloud storage so any family member can view receipts from `Activity`, and schedule local device reminders for upcoming loan due dates and 80% budget alerts.
**Done when:** a receipt scanned by one family member renders in another member's receipt viewer, and enabled bill due alerts fire locally before the due date.
- [x] Design it (spec): `/architect receipt cloud storage & bill reminders`
- [ ] Build it: `/develop receipt cloud storage & bill reminders`
  - [ ] Tighten receipt `storagePath == null` contract, remove Firebase Storage, and configure `expo-notifications` (AC-1, AC-3, AC-9)
  - [ ] Add `local_notification_state` and `auth_session_state` migration, synchronous `12` table wipe, and OS notification cancellation (AC-2)
  - [ ] Build loan and budget notification planner, repository, Expo adapter, and serialized wipe fenced reconciler (AC-4, AC-5, AC-6, AC-7)
  - [ ] Wire root handler, lifecycle triggers, deep links, and `Home` / `FamilyHub` permission UI (AC-3, AC-6, AC-7, AC-8, AC-9)
  - [ ] Add unit, Firestore Rules, wipe fence, and RNTL notification tests (`Beta` tier) (AC-1 to AC-9)
- [ ] Verify it: `/check verify receipt cloud storage & bill reminders`
- [ ] Test it: `/test receipt cloud storage & bill reminders`
Spec [0013](../specs/0013-receipt-details-sync-bill-reminders.md)

## Slice 8: Envelope budgeting & salary splitting

### 15. Envelope budgeting & salary splitting · in-progress
Split incoming salaries into category envelopes with carried over balances and envelope transfers so each envelope balance acts as the real spending budget.
**Done when:** you can split recorded income into envelopes, carry unspent balances across periods, transfer money between envelopes, and see real time envelope balances and unassigned cash on Home and Budgets.
- [x] Design it (spec): `/architect envelope budgeting & salary splitting`
- [x] Build it: `/develop envelope budgeting & salary splitting`
  - [x] Additive schema, Drizzle migration, sync schemas, and Firestore rules (AC-1)
  - [x] Envelope rollover queries, transfer & split rule repositories, and loan envelope provisioning (AC-2, AC-5, AC-6, AC-7)
  - [x] Quick Add shortfall coverage and post income salary split flow (AC-3, AC-4, AC-7)
  - [x] Home and Budgets envelope UI, Transfer & Split sheets, and admin split editor (AC-2 to AC-7)
  - [x] Unit, Firestore Rules emulator, and RNTL component tests (AC-1 to AC-7)
- [ ] Verify it: `/check verify envelope budgeting & salary splitting`
- [x] Test it: `/test envelope budgeting & salary splitting`
Spec [0015](../specs/0015-envelope-budgeting-salary-splitting/index.md) · code in `src/features/envelopes/`, `src/db/`, `src/features/sync/`, `src/features/transactions/`, `src/features/loans/`, `src/features/home/`, `src/features/budgets/`, `src/app/(tabs)/`, `firestore.rules`

### 16. Envelopes first UI & logic · in-progress
Retire legacy `Monthly Budgets` wording and `budgets.limitCents` cap logic across `Envelopes`, `Home`, `FamilyHub`, and `80%` alerts so the envelope balance is the real spending budget everywhere.
**Done when:** the `Budgets` tab is renamed `Envelopes`, renders one `EnvelopeSummaryCard` plus `EnvelopeCategoryCard` list with `+ New Envelope` and `EnvelopeDetailSheet`, and `Home`, `FamilyHub`, and alerts use envelope math and wording.
- [x] Design it (spec): `/architect envelopes first ui & logic`
- [x] Build it: `/develop envelopes first ui & logic`
  - [x] Build `EnvelopeSummaryCard` and `EnvelopeCategoryCard` (AC-2, AC-3)
  - [x] Drive `useBudgetsDashboard`, `80%` / `Needs Cover` alerts, and `getCategoryPeriodTransactions` from `getEnvelopeSnapshot` (AC-3, AC-4)
  - [x] Update `BudgetDetailSheet`, `BudgetsScreen`, tab label, `Home`, and `FamilyHub` to `Envelopes` UI and wording (AC-1 to AC-5)
  - [x] Update `budgets.test.tsx`, `home-components.test.tsx`, and `envelope-components.test.tsx` (AC-1 to AC-5)
- [ ] Verify it: `/check verify envelopes first ui & logic`
- [x] Test it: `/test envelopes first ui & logic`
Spec [0016](../specs/0016-budgets-envelope-ui-consolidation/index.md) · code in `src/features/envelopes/`, `src/features/budgets/`, `src/app/(tabs)/`, `src/components/navigation/`, `src/features/home/`, `src/app/family-hub.tsx`, `src/features/family-hub/`

## Slice 9: UI aesthetic refresh

### 17. UI aesthetic refresh & top bars · in-progress
Update `design.md` tokens, base UI primitives, and tab layouts (Home, Activity, Envelopes, Loans, and `HearthTabBar`) to the soft lavender and periwinkle indigo aesthetic from your reference image, adding the shared top bar (`ScreenHeader`), `HomeAlertsSheet`, and `ActivityFilterSheet` without changing underlying data or money math.
**Done when:** Home, Activity, Envelopes, Loans, and the bottom tab bar match the refreshed aesthetic and top bar navigation with all unit, RNTL, lint, and typecheck checks passing.
- [x] Design it (spec): `/architect ui aesthetic refresh & top bars`
- [x] Build it: `/develop ui aesthetic refresh & top bars`
  - [x] Update `design.md`, `tokens.json`, `Card`, `HeroGradientCard`, `SegmentedControl`, `Icon`, and add `ScreenHeader` (AC-1, AC-2)
  - [x] Restyle Home (`HomeHeader`, `SafeToSpendCard`, `SummaryPills`, `RecentTransactionsCard`) and add `HomeAlertsSheet` (AC-3, AC-7)
  - [x] Restyle `Activity` with back/filter top bar, 3 tab segmented pill, contiguous day cards, and `ActivityFilterSheet` (AC-4, AC-7)
  - [x] Restyle `Envelopes`, `Loans`, and `HearthTabBar` with `ScreenHeader`, overflow menu, and circular icon badges (AC-5, AC-6, AC-7)
  - [x] Update and pass Jest / RNTL test suites, lint, and typecheck (AC-1 to AC-7)
- [ ] Verify it: `/check verify ui aesthetic refresh & top bars`
- [ ] Test it: `/test ui aesthetic refresh & top bars`
Spec [0017](../specs/0017-ui-aesthetic-refresh-top-bars.md) · code in `design.md`, `src/theme/`, `src/components/`, `src/features/`, `src/app/(tabs)/`

### 18. Home balance card & quick actions · in-progress
Update Home's layout below the greeting to show an all time net balance hero card (with `All Time`, `This Year`, and `This Month` switcher, privacy eye toggle, and concise income and expenses inside the card), followed by a four button quick action row (`Expense`, `Income`, `Scan Receipt`, `Envelopes`), any eligible loan reminder, and all history `Recent` transactions, removing `PeriodPickerSheet` and `SummaryPills` from Home.
**Done when:** Home renders `NetBalanceCard`, `HomeQuickActions`, `LoanReminderBanner`, and all history `Recent` transactions with `PeriodPickerSheet` and `SummaryPills` removed from Home and all Jest, RNTL, lint, and typecheck checks passing.
- [x] Design it (spec): `/architect home balance card & quick actions`
- [x] Build it: `/develop home balance card & quick actions`
  - [x] Compute `totalsByTimeframe` in `getHomeDashboardSnapshot()` and return all history recent transactions (AC-2, AC-4, AC-6, AC-7)
  - [x] Add `quickAddInitialAction` and `openQuickAddScan()` in `useAppStore` and wire `QuickAddSheet` scanner launch (AC-5)
  - [x] Add icons, build `NetBalanceCard` and `HomeQuickActions`, update `HomeLoadingSkeleton`, and update Home screen (AC-1, AC-2, AC-3, AC-5, AC-6, AC-7)
  - [x] Update Home, Budgets, and Envelopes Jest / RNTL test suites (AC-1 to AC-7)
- [ ] Verify it: `/check verify home balance card & quick actions`
- [ ] Test it: `/test home balance card & quick actions`
Spec [0018](../specs/0018-home-balance-card-quick-actions/index.md) · code in `src/features/home/`, `src/app/(tabs)/index.tsx`, `src/store/app-store.ts`, `src/features/transactions/`, `src/components/ui/Icon.tsx`

### 19. More quick actions & Analytics · in-progress
Update Home's four quick action tiles to `Expense`, `Income`, `Scan Receipt`, and `More` (opening `MoreQuickActionsSheet` with all household shortcuts), and add a dedicated `Analytics` screen with `Spending`, `Income`, `Envelopes`, and `Loans` tabs, a `react-native-svg` donut ring chart, an insight banner, and a six month trend bar chart.
**Done when:** Home shows `More` as the fourth quick action tile opening all shortcuts, `/analytics` renders all four tabs with real SQLite figures and charts, and all Jest, RNTL, lint, and typecheck checks pass.
- [x] Design it (spec): `/architect more quick actions & analytics`
- [ ] Build it: `/develop more quick actions & analytics`
  - [ ] Update `HomeQuickActions` to `Expense`, `Income`, `Scan Receipt`, and `More`, and build `MoreQuickActionsSheet` (AC-1)
  - [ ] Build `getAnalyticsSnapshot()` and `useAnalyticsDashboard()` with Spending/Income breakdowns, insight math, 6 month trend, Envelopes, and Loans (AC-4, AC-6, AC-7)
  - [ ] Build `AnalyticsDonutChart`, `AnalyticsTrendChart`, `AnalyticsInsightBanner`, and `src/app/analytics.tsx` with `ScreenHeader` and `PeriodPickerSheet` (AC-2, AC-3, AC-4, AC-5, AC-6)
  - [ ] Add Analytics unit and RNTL tests and update Home quick actions tests (AC-1 to AC-7)
- [ ] Verify it: `/check verify more quick actions & analytics`
- [ ] Test it: `/test more quick actions & analytics`
Spec [0019](../specs/0019-more-quick-actions-analytics.md)

## Deferred
Out of scope for the current build pass, kept so the plan stays honest.
- **Multi currency live FX conversion**: store and convert transactions across multiple currencies · needs a decision
- **Automated bank feed sync**: link bank cards or Open Banking feeds · needs a decision
- **Recurring transaction rules**: auto create scheduled bills and paychecks · needs a decision
- **CSV & PDF exports**: generate monthly statements or tax reports · needs a decision
- **Apple Sign In UI & one tap invite copy**: enable Apple Sign In button before iOS App Store release and optionally add `expo-clipboard` (from spec 0004) · needs a decision

## Legend

**The decision box.** Every feature carries exactly one, the sub task whose label ends with `(spec)`. Its wording varies (`Design it (spec)` normally, `Decide the stack (spec)` on Stack & architecture), so skills locate it by that `(spec)` suffix, never by an exact label. Every other box is an execution box and `/architect` never ticks one.

**Feature lifecycle**: the scope updates as a feature moves; each row is what it shows and who sets it:

| State | Set by | The feature shows |
|---|---|---|
| `planned` · needs a decision | `/scope` | one box: `Design it (spec): /architect <feature>` |
| `in-progress` (designed) | **`/architect` at spec capture** | `Design it` ticked; spec linked; `Build it: /develop <feature>` + 2 to 5 milestones; the tier's closing boxes (`Verify it` Alpha+, `Test it` Beta+, `Review it` + `Document it` GA); any surfaced follow up enrolled |
| `in-progress` (building) | `/develop` | milestone sub boxes tick one by one; code pointer filled |
| `in-progress` (verified) | `/check verify` | `Build it` + milestones ticked; `Verify it` ticked |
| `done` | **you, when you decide it is** (any skill sets it when you say so); `/sync` reconciles | boxes you ran ticked, skipped ones marked skipped; the tier's last stage (`Prototype` → after `/develop`; `Alpha` → after `/check verify`; `Beta`/`GA` → after `/test`) is the suggested point to call it done; `/sync` captures conventions |

- **Next step** = the first unticked box (always a command or a tracked milestone).
- **needs a decision** = run `/architect` first; otherwise straight to `/develop` (or `/audit` for standards & tooling). The tag drops once the spec is captured.
- **Atomic build tasks live in the spec's `## Build plan`, not here**: the scope carries only the milestone rollup.
- **Status** `planned` → `in-progress` → `done`, plus `existing` (pre workflow) and `dropped` (de scoped, kept for history).
- **Approach tag** beside a heading (e.g. `· Facade`) overrides the project default for that feature; no tag = inherits it.
- **Workflow tier tag** beside a heading (e.g. `· GA`, `· Prototype`) sets that one feature's rigor above or below the project default; no tag inherits the default. It decides the feature's check boxes and each skill's next suggestion.
- **Workflow** (header line) is the project default, what runs after `/develop`: **Prototype** = nothing (trust develop's own build time self check); **Alpha** = `/check verify`; **Beta** = `/check verify` then `/test`; **GA** = adds a fresh model `/check review` then `/document`. A feature built on an unratified decision (an `Assumed` spec) stays flagged, but that never blocks `done`.
- **Pointer line** (`spec <n> · code in <path>`): the spec link added by `/architect`, the code path by `/develop`.
