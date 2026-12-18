# 0017. UI aesthetic refresh and shared top bars

**Date**: 2026-12-18
**Status**: In Progress

## Summary

Hearth updates its visual aesthetic to match your reference mockup with a soft lavender canvas, elevated white cards, circular tinted icon badges, and a periwinkle indigo gradient hero card. It also adds a shared top bar across Home (hamburger menu and notification bell), Activity (back button and filter button), and Envelopes (hamburger menu and overflow menu). All underlying SQLite queries, envelope math, sync rules, and existing data elements stay unchanged.

## Context

Hearth currently renders a cool gray canvas (`#F7F8FA`) with 1px bordered white cards, square muted emoji tiles, and minimal per screen headers that place the period picker and `AvatarStack` directly at the top of Home. While functional, the visual hierarchy feels flat compared to the softer, layered card aesthetic in your target design.

Because `design.md` and `src/theme/tokens.json` already centralize colors, spacing, radii, and shadows for the entire app, visual inconsistencies or ad hoc overrides in individual screens would drift from the design system. We need a coordinated update to the shared tokens, base primitives, and screen layouts without disturbing the tested business logic behind Home, Activity, Envelopes, or Loans.

## Requirements

**User stories**:
- As a household member, I want a clean, layered card aesthetic with soft shadows and circular icon badges so my financial overview feels calm and scannable.
- As a household member, I want a consistent top bar on Home, Activity, and Envelopes so I can reach Family Hub, alerts, filters, and secondary actions from familiar places.

**Acceptance criteria**:
- **AC-1**: `design.md` and `src/theme/tokens.json` (plus `src/theme/tokens.ts` and `tailwind.config.js` where mapped) update app wide to exact token values: soft lavender canvas (`bgCanvas`: `#F4F5FB`), hairline border (`borderSubtle`: `#ECEEF5`), elevated white cards (`bgCard`: `#FFFFFF` with `shadows.card`: `0 4px 16px #1E293B0D` and subtle hairline fallback), periwinkle indigo gradient (`brand`: `#5B6BFF`, `brandGradientEnd`: `#4338CA`, `shadows.hero`: `0 12px 28px #4338CA33`), and `40px` circular icon badges (`radii.full`) tinted at `18%` opacity from `category.colorToken` (or `incomeTint` / `brandTint` for income and loan rows), with zero hardcoded hex values inside components.
- **AC-2**: `src/components/ui/Icon.tsx` adds `menu`, `bell`, `slidersHorizontal`, `moreVertical`, and `wallet` (using `lucide-react-native`), and a shared `ScreenHeader` primitive renders circular `44pt` minimum touch target icon buttons (or an equal width spacer) on the left and right with an optional centered `numberOfLines={1}` title so Home, Activity, Envelopes, and Loans share one consistent header geometry down to `320pt` viewports.
- **AC-3**: **Home** (`src/app/(tabs)/index.tsx`) displays the top bar with a left hamburger button (opening `/family-hub`) and a right notification bell button (showing a dot indicator when any loan reminder or active envelope warning exists, and opening `HomeAlertsSheet` where tapping a loan alert opens Quick Add in `loan_banner` mode and tapping an envelope alert navigates to `Envelopes`), followed by a dynamic time of day greeting (`Good Morning` for `05:00` to `11:59`, `Good Afternoon` for `12:00` to `17:59`, `Good Evening` for `18:00` to `04:59`, with active member `displayName` or `"there"` fallback, `numberOfLines={1}`), the restyled `SafeToSpendCard` (with `PeriodPickerSheet` pill and optional `rangeLabel` tucked inside the top left using `surfaceDarkTranslucent` and a `42px` frosted `wallet` badge on the right), `SummaryPills`, `LoanReminderBanner` (when eligible), and `RecentTransactionsCard` using circular tinted icon badges.
- **AC-4**: **Activity** (`src/app/(tabs)/activity.tsx`, mapping to Transactions in the mockup) displays the top bar with a left back button (calling `router.navigate('/')` to return to Home), centered `Activity` title, and right filter button (opening an RN `Modal` `ActivityFilterSheet` for `Member`, `Loans`, and `Has Receipt` with an active dot when any secondary filter is applied), followed by a 3 tab `SegmentedControl` (`All`, `Income`, `Expense`), the search bar, and contiguous date grouped white `Card` containers whose rows use circular tinted icon badges and colored tabular amounts.
- **AC-5**: **Envelopes** (`src/app/(tabs)/budgets.tsx`, mapping to Budget in the mockup) displays the top bar with a left hamburger button (opening `/family-hub`), centered `Envelopes` title, and right `moreVertical` RN `Modal` menu (housing `Period Picker` and `Split Rules`), followed by the restyled `EnvelopeSummaryCard` (`Left in Envelopes`, `Ready to Assign`, `Spent`, rounded progress bar, and `Split Salary` / `Transfer` actions), an `Envelopes` section header with `+ New Envelope` on the right, and `EnvelopeCategoryCard` rows preserving `Carried over`, `split%`, `Needs Cover` + `Cover` CTA, circular tinted icon badges, rounded progress bar, and right aligned percentage (guarded by `totalFundsCents > 0`, showing `Over` when unfunded).
- **AC-6**: **Loans** (`src/app/(tabs)/loans.tsx`) renders `ScreenHeader` (empty left spacer, centered `"Loans"` title, right `plus` `IconButton` opening `LoanFormModal`) and `HearthTabBar` (`src/components/navigation/HearthTabBar.tsx`) adopts the rounded frosted tab bar and glowing centered `+` button while preserving Hearth's existing four tabs (`Home`, `Envelopes`, `Loans`, `Activity`).
- **AC-7**: SQLite schemas, repository write paths, sync contracts, and money math remain unchanged (with read only snapshot and filter extensions limited to `getHomeDashboardSnapshot` alerts and `useActivityFeed` orthogonal `hasReceiptOnly` filtering), and existing plus updated Jest / RNTL tests pass across all touched screens and primitives without skipped assertions.

## Options considered

### Option 1: Update shared tokens in `design.md` and `tokens.json` app wide with a shared `ScreenHeader`

Update the canonical token values in `src/theme/tokens.json` and `design.md`, enhance `Card` and `HeroGradientCard` once, add `ScreenHeader`, `HomeAlertsSheet`, and `ActivityFilterSheet`, and restyle Home, Activity, Envelopes, Loans, and `HearthTabBar` to match the mockup while keeping all data hooks intact.

**Pros**:
- Single source of truth keeps every screen, modal, and sheet visually unified.
- Updating `Card` and `HeroGradientCard` once avoids duplicate styling code across features.
- Reuses existing `FamilyHub`, `PeriodPickerSheet`, loan reminders, and envelope alert logic with zero schema or query changes.

**Cons**:
- Changes the look of secondary screens (Loans and sheets) at the same time, requiring visual verification across all tabs.
- Existing RNTL snapshot or test assertions that check old header labels or `AvatarStack` placement on Home will need updating.

### Option 2: Scope visual overrides locally to Home, Activity, and Envelopes

Leave `design.md` and `src/theme/tokens.json` untouched and pass custom styles or local wrapper components only inside the three target tabs.

**Pros**:
- Smaller blast radius on Loans and existing modals.

**Cons**:
- Creates visual mismatch between the three refreshed tabs and the rest of the app (Loans, Quick Add, and detail sheets).
- Breaks the `AGENTS.md` convention that all UI builds to `design.md` with zero hardcoded hex values.

## Decision

**Chosen option**: Option 1: Update shared tokens in `design.md` and `tokens.json` app wide with a shared `ScreenHeader`

We will update `design.md` and `src/theme/tokens.json` app wide to the softer lavender canvas, elevated white cards, circular icon badges, and periwinkle indigo gradient, introduce a shared `ScreenHeader` component with `HomeAlertsSheet` and `ActivityFilterSheet`, and restructure Home, Activity, Envelopes, Loans, and `HearthTabBar` layouts without modifying underlying data or business logic.

**Implementation skills**: `expo-design-system` (`expo/skills`, `.agents/skills/expo-design-system/`) · `expo-router` (`expo/skills`, `.agents/skills/expo-router/`) · `styling-nativewind-v4-expo` (`tristanmanchester/agent-skills`, `.agents/skills/styling-nativewind-v4-expo/`)

## Rationale

Updating `src/theme/tokens.json` and `design.md` directly aligns with your existing token bridge architecture and prevents style drift between tabs and bottom sheets. Routing the hamburger button to `FamilyHub` and the notification bell to a lightweight `HomeAlertsSheet` backed by existing loan and envelope alerts delivers the exact top bar structure from your image without adding a heavy drawer navigator or new backend tables. Keeping all data queries untouched protects offline sync and envelope accounting invariants.

## Feature design

**Data model sketch**:
No SQLite tables, Drizzle migrations, or Firestore collections are added or modified. All data comes from existing hooks (`useHomeDashboard`, `useActivityFeed`, `useBudgetsDashboard`, `useLoansDashboard`, and `useAuthStore`).

**Token and visual updates (`src/theme/tokens.json` and `design.md`)**:
- `bgCanvas`: `#F4F5FB` (soft lavender canvas).
- `borderSubtle`: `#ECEEF5` (subtle card hairline).
- `brand` and `brandGradientEnd`: `#5B6BFF` to `#4338CA` (periwinkle indigo hero and primary pill gradient) with outer glow `shadows.hero` (`0 12px 28px #4338CA33`).
- `shadows.card`: `0 4px 16px #1E293B0D` applied on `Card` alongside the `1px` `borderSubtle` hairline so cards elevate cleanly on iOS and Android.
- `iconBadge`: `40px` circular container (`radii.full`) using `18%` tint derived from `category.colorToken` (or `incomeTint` for income and `brandTint` for loan payments) with the existing emoji or icon centered.

**Component and screen inventory**:
- `ScreenHeader` (`src/components/ui/ScreenHeader.tsx`, new): 3 slot top bar (`left` circular `IconButton` or spacer, centered `numberOfLines={1}` title, `right` circular `IconButton` with optional unread dot badge). Enforces `minHeight: 44` and `44pt` touch targets.
- `HomeAlertsSheet` (`src/features/home/components/HomeAlertsSheet.tsx`, new): RN `Modal` displaying active loan due reminders (tapping opens Quick Add in `loan_banner` mode) and `80%` / `Needs Cover` envelope warnings (tapping closes sheet and navigates to `Envelopes`).
- `ActivityFilterSheet` (`src/features/transactions/components/ActivityFilterSheet.tsx`, new): RN `Modal` housing `Member` picker, `Loans` toggle, and `Has Receipt` toggle, preventing nested modal conflicts with `BottomSheetModal`.
- `HomeHeader` (`src/features/home/components/HomeHeader.tsx`, updated): renders `ScreenHeader` (hamburger -> `router.push('/family-hub')`, bell -> `HomeAlertsSheet`) plus time of day greeting (`Good Morning` `05:00` to `11:59`, `Good Afternoon` `12:00` to `17:59`, `Good Evening` `18:00` to `04:59`, active member `displayName` or `"there"` fallback).
- `SafeToSpendCard` (`src/features/home/components/SafeToSpendCard.tsx`, updated): receives `periodLabel`, `rangeLabel`, and `onPressPeriod` to render a compact `surfaceDarkTranslucent` period pill at top left (with `rangeLabel` below when `budgetResetDay > 1`), large tabular balance, `Ready to Assign` subtitle, and a `42px` `surfaceDarkTranslucent` rounded square `wallet` badge on the right.
- `Activity` (`src/app/(tabs)/activity.tsx`, updated): `ScreenHeader` (`chevronLeft` calling `router.navigate('/')`, `"Activity"`, `slidersHorizontal` filter button), 3 tab `SegmentedControl` (`All`, `Income`, `Expense`), search bar, and contiguous date grouped `Card` sections per `FlatList` page with hairline row dividers and circular icon tiles.
- `Envelopes` (`src/app/(tabs)/budgets.tsx`, updated): `ScreenHeader` (`menu` -> `/family-hub`, `"Envelopes"`, `moreVertical` -> RN `Modal` menu with `Period Picker` and `Split Rules`), restyled `EnvelopeSummaryCard`, section header (`Envelopes` + `+ New Envelope` link), and `EnvelopeCategoryCard` rows preserving `Carried over`, `split%`, `Needs Cover` + `Cover` CTA, circular icon tiles, and right aligned percentage (`Over` when `totalFundsCents <= 0`).
- `Loans` (`src/app/(tabs)/loans.tsx`, updated) and `HearthTabBar` (`src/components/navigation/HearthTabBar.tsx`, updated): `Loans` uses `ScreenHeader` (left spacer, centered `"Loans"`, right `plus` `IconButton`), and `HearthTabBar` uses the softer rounded frosted bar + glowing `+` FAB.

**Value sourcing**:
| Surface | Value displayed / computed | Source |
|---|---|---|
| `HomeHeader` greeting | Time of day (`Morning` / `Afternoon` / `Evening`) and member display name | Local device clock (`new Date().getHours()`) and active member in `members` matching `useAuthStore.uid` (fallback `"there"`) |
| `HomeHeader` bell badge | Unread dot visibility (`hasAlerts`) | `alerts.length > 0` from `getHomeDashboardSnapshot()` (respecting `alert80PctEnabled` and `budgetAlertDismissals`) |
| `HomeAlertsSheet` | Loan reminder row and envelope warning rows | `alerts` array returned by `getHomeDashboardSnapshot()` |
| `SafeToSpendCard` | `Left in Envelopes`, `Ready to Assign`, `periodLabel`, `rangeLabel` | Existing `snapshot.safeToSpendCents`, `snapshot.unassignedCashCents`, `period.label`, `period.rangeLabel` |
| `Activity` segmented & filter | `typeFilter` (`all`, `income`, `expense`, `loan`), `hasReceiptOnly`, `memberId` | Orthogonal filter state in `useActivityFeed` (`listActivityTransactions` updated for `hasReceiptOnly`) |
| `EnvelopeCategoryCard` | Progress percentage (`0%` to `100%+`, or `Over` when unfunded) | `totalFundsCents > 0 ? Math.round((spentCents / totalFundsCents) * 100) : null` where `totalFundsCents = availableCents + spentCents` |

**Key invariants**:
- Zero changes to SQLite schemas, repository write paths, sync engine, or money math (`*_cents`).
- Every interactive control meets `44pt` by `44pt` minimum touch target.
- Every currency and percentage display uses `AppText` with `tabular`.
- Zero hardcoded hex colors outside `src/theme/tokens.json`.

**Critical test scenarios**:
- **Tokens & shared primitives**: Verify updated `tokens.json` parity, `ScreenHeader` `44pt` touch targets, and `Icon` rendering for new icons (`menu`, `bell`, `slidersHorizontal`, `moreVertical`, `wallet`), verifies **AC-1**, **AC-2**.
- **Home layout & top bar**: Verify hamburger navigates to `/family-hub`, bell opens `HomeAlertsSheet` with active alerts, greeting renders member name, and `SafeToSpendCard` opens `PeriodPickerSheet`, verifies **AC-3**.
- **Activity mapping**: Verify back button navigates to Home, 3 tab `SegmentedControl` switches `All` / `Income` / `Expense`, filter button opens `ActivityFilterSheet` for `Member` / `Loans` / `Has Receipt`, and date grouped cards render circular icon tiles, verifies **AC-4**.
- **Envelopes mapping**: Verify hamburger opens `/family-hub`, `moreVertical` opens secondary actions (`Split Rules`), `+ New Envelope` opens `CategoryFormModal`, and `EnvelopeCategoryCard` renders circular icon tiles and tabular percentages, verifies **AC-5**.
- **Tab bar & Loans parity**: Verify `HearthTabBar` preserves all 4 tabs + `+` FAB and `Loans` renders with `ScreenHeader`, verifies **AC-6**, **AC-7**.

## Build plan

1. Update `design.md`, `src/theme/tokens.json`, `src/theme/tokens.ts`, `tailwind.config.js`, `Card`, `HeroGradientCard`, `SegmentedControl`, `Icon`, and add `ScreenHeader`, satisfies **AC-1**, **AC-2**.
2. Restyle `HomeHeader`, `SafeToSpendCard`, `SummaryPills`, `RecentTransactionsCard`, and add `HomeAlertsSheet` on Home (`src/app/(tabs)/index.tsx`), satisfies **AC-3**, **AC-7**.
3. Restyle `Activity` (`src/app/(tabs)/activity.tsx`), grouped transaction rows, and add `ActivityFilterSheet`, satisfies **AC-4**, **AC-7**.
4. Restyle `Envelopes` (`src/app/(tabs)/budgets.tsx`), `EnvelopeSummaryCard`, `EnvelopeCategoryCard`, `Loans` (`src/app/(tabs)/loans.tsx`), and `HearthTabBar`, satisfies **AC-5**, **AC-6**, **AC-7**.
5. Update and run Jest / RNTL test suites (`__tests__/components/`, `__tests__/features/home/`, `__tests__/features/budgets/`, `__tests__/app/`), lint, and typecheck, satisfies **AC-1** through **AC-7**.

## Consequences

**Positive**:
- Visually cohesive, modern fintech aesthetic across the app matching your target mockup.
- Consistent top bar navigation and cleaner separation of primary vs secondary filters on Activity and Envelopes.
- Zero risk to offline SQLite data, sync, or envelope accounting logic.

**Negative / tradeoffs**:
- Removing `AvatarStack` from Home's top bar trades one tap visibility of family avatars for the hamburger icon, though `FamilyHub` remains one tap away.
- Moving `Loans` and `Has Receipt` filters into `ActivityFilterSheet` adds one tap for those two filters to keep the top segmented bar uncluttered.

**Neutral**:
- Existing RNTL tests that query `AvatarStack` on Home or inline `Loans`/`Has Receipt` chips on Activity will be updated to match the new controls.

## Follow-up

- [ ] Run `/sync` after implementation completes so `src/components/AGENTS.md` and `src/features/home/AGENTS.md` reflect `ScreenHeader`, `HomeAlertsSheet`, and `ActivityFilterSheet`.
