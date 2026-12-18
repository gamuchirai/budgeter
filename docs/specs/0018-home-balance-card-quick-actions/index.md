# 0018. Home balance card and quick actions layout

**Date**: 2026-12-18
**Status**: In Progress

## Summary

Home switches from a billing period safe to spend card with separate summary pills to a clean net balance hero card with a timeframe switcher (`All Time`, `This Year`, `This Month`), an eye toggle to hide amounts, and concise income and expense totals tucked inside the card. Below the hero card, a four button quick action row gives one tap access to `Expense`, `Income`, `Scan Receipt`, and `Envelopes`, while `Recent Transactions` always shows the five latest entries across all history. Existing Hearth colors, the top bar, the greeting section, and all underlying envelope and loan math stay unchanged.

## Requirements

**User stories**:
- As a household member, I want to see my true running net balance as far back as history accounts for, with a quick toggle for `All Time`, `This Year`, and `This Month`, so I always know where the household stands.
- As a household member, I want concise income and expense totals inside the balance card and four quick action buttons right below it so I can log spending, add income, scan a receipt, or open Envelopes in one tap.

**Acceptance criteria**:
- **AC-1**: `HomeHeader` (the top bar with menu and alert bell, plus the time of day greeting and member name) and all Hearth theme colors in `design.md` and `src/theme/tokens.json` remain unchanged.
- **AC-2**: `PeriodPickerSheet` and the billing period pill and range caption are removed from `Home` (`src/app/(tabs)/index.tsx` and the Home hero card). `Home` no longer reads or mutates `selectedPeriodOffset` for its balance or recent transactions. (Envelopes and `PeriodPickerSheet` itself remain intact for `Envelopes`.)
- **AC-3**: The Home hero card (`NetBalanceCard`, replacing `SafeToSpendCard`) renders inside `HeroGradientCard` with:
  - Top row left: `Total Balance` label (`AppText` `variant="caption"`, `weight="semibold"`, `tone="inverse"`) and an eye icon button (`eye` / `eyeOff`, `44pt` minimum touch target via `hitSlop`, `accessibilityLabel` `"Hide amounts"` when visible and `"Show amounts"` when masked) that toggles balance privacy masking (`••••`) in component state (unmasked by default).
  - Top row right: a translucent pill (`surfaceDarkTranslucent`, minimum `34pt` height with `hitSlop` reaching `44pt`) displaying the active timeframe (`All Time`, `This Year`, or `This Month`) with a `chevronDown` icon; tapping it opens a compact RN `Modal` selector listing `All Time`, `This Year`, and `This Month` (defaulting to `all_time` on app launch).
  - Middle figure: the household net balance (`incomeCents - outflowCents`, normalizing `-0` to `0`) for the active timeframe formatted with `formatCurrencyCents` in `household.baseCurrency` using `AppText` (`variant="hero"`, `tabular`, `tone="inverse"`, `numberOfLines={1}`, `adjustsFontSizeToFit`, `minimumFontScale={0.75}`), or bare `'••••'` when masked (with matching `accessibilityLabel` `"Balance hidden"`).
  - Bottom row: a concise two column summary inside the card showing `Income` (`formatCurrencyCents(0, baseCurrency)` when zero, else `+${formatCurrencyCents(incomeCents, baseCurrency)}`) with `arrowUp` and `Expenses` (`formatCurrencyCents(0, baseCurrency)` when zero, else `-${formatCurrencyCents(outflowCents, baseCurrency)}`) with `arrowDown` for the same active timeframe, using `tabular` inverse text (`numberOfLines={1}`, `adjustsFontSizeToFit`), or bare `'••••'` when masked. The separate `SummaryPills` cards below the hero card are removed from Home.
- **AC-4**: `getHomeDashboardSnapshot()` in `src/features/home/queries.ts` returns `Result<HomeDashboardSnapshot | null, StorageError>`, validates `assertValidBudgetResetDay(household.budgetResetDay)` for the current cycle (`offset = 0`), preserves `currentPeriodMonthKey` (for loan reminder dismissal) and `alerts` (including `loan_due` and `envelope_warning` at `offset = 0` for `HomeAlertsSheet`), and computes `totalsByTimeframe: Record<HomeTimeframe, TimeframeTotals>` in one SQLite `SUM(CASE WHEN ...)` pass over active `transactions` (`deletedAtMs IS NULL`) scoped by device local calendar boundaries:
  - `all_time`: all active transactions for the household.
  - `this_year`: `occurredAtMs >= resolveLocalDateStart(year, 1, 1)` and `< resolveLocalDateStart(year + 1, 1, 1)`.
  - `this_month`: `occurredAtMs >= resolveLocalDateStart(year, month, 1)` and `< resolveLocalDateStart(nextMonth.year, nextMonth.month, 1)` via `shiftYearMonth(year, month, 1)`.
- **AC-5**: Directly below the hero card, a four column `HomeQuickActions` row (`gap: spacing.sm`) renders four rounded square icon tiles (`radii.pillCard`, elevated white surface `bgCard` with `shadows.card` and `borderSubtle` hairline, `44pt+` touch targets wrapping tile and label) with centered `AppText` (`variant="micro"`, `numberOfLines={1}`, `adjustsFontSizeToFit`) labels underneath:
  - `Expense` (`arrowDown` icon): calls `openQuickAddCreate('expense')`.
  - `Income` (`arrowUp` icon): calls `openQuickAddCreate('income')`.
  - `Scan Receipt` (`camera` icon): calls `openQuickAddScan()`, which sets `quickAddInitialAction: 'scan'` in `useAppStore` so `QuickAddSheet` opens `ReceiptScannerModal` once `QuickAddSheetContent` is `ready` (falling back to the missing catalog notice if none exists; closing the scanner stays in `QuickAddSheet` in `expense` mode).
  - `Envelopes` (`budgets` icon): navigates to `/(tabs)/budgets`.
- **AC-6**: `LoanReminderBanner` continues to appear between `HomeQuickActions` and `RecentTransactionsCard` when an active loan is due in the current local billing window (`selectedOffset = 0`), with `Dismiss` persisting `reminderDismissedMonth` using `snapshot.currentPeriodMonthKey` and `Pay` calling `openQuickAdd('loan_banner')`.
- **AC-7**: `RecentTransactionsCard` keeps its `"Recent"` heading with `See all` navigating to `/activity` and always displays up to `5` most recent active transactions across all history (`occurredAtMs DESC, createdAtMs DESC`, no timeframe filter), with tapping a row opening `TransactionDetailSheet`. When a household has zero transactions, it shows `"No transactions yet"` and `"Tap Expense or + below to log your first transaction"`. `HomeLoadingSkeleton` updates its two pill placeholders to a four tile quick action skeleton.

## Decision

**Chosen option**: Option 1: Refactor Home hero card and snapshot query in place

Update `getHomeDashboardSnapshot()` and `src/app/(tabs)/index.tsx` in place to compute net balance (`all_time`, `this_year`, `this_month`), move concise income and expense totals inside the hero card, and add the four button `HomeQuickActions` row below it.

**Implementation skills**: `expo-design-system` (`expo/skills`, `.agents/skills/expo-design-system/`) · `expo-router` (`expo/skills`, `.agents/skills/expo-router/`)

## Feature design

**Data model sketch**:
No SQLite or Firestore schema changes. All figures derive from existing `transactions`, `loans`, `categories`, `members`, and `households` tables.

**API surface**:
Local TypeScript interfaces in `src/features/home/queries.ts`, `src/features/home/use-home-dashboard.ts`, and `src/store/app-store.ts`:

| Symbol | Inputs | Outputs | Notes |
|---|---|---|---|
| `getHomeDashboardSnapshot` | `{ currentDate, currentUserId }` | `Result<HomeDashboardSnapshot \| null, StorageError>` | returns `totalsByTimeframe`, `currentPeriodMonthKey`, `alerts`, `loanReminder`, `recentTransactions` |
| `useAppStore.openQuickAddScan` | none | sets `isQuickAddOpen: true`, `quickAddMode: 'expense'`, `quickAddInitialAction: 'scan'` | cleared by all `openQuickAdd*`, `closeQuickAdd`, `setQuickAddOpen(false)`, `resetSessionUi` |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Home hero totals | `totalsByTimeframe` (`netBalanceCents`, `incomeCents`, `outflowCents`) | single `SUM(CASE WHEN ...)` pass over active `transactions` in `getHomeDashboardSnapshot` |
| Timeframe boundaries | `yearStartMs`, `nextYearStartMs`, `monthStartMs`, `nextMonthStartMs` | `resolveLocalDateStart()` and `shiftYearMonth()` in `src/lib/period.ts` |
| Currency formatting | formatted money string | `formatCurrencyCents(amountCents, household.baseCurrency)` (`-0` normalized to `0`) |
| Privacy mask | `'••••'` string | local `useState(false)` in `NetBalanceCard` (defaults to unmasked on launch) |
| Loan reminder & dismissal | `loanReminder`, `currentPeriodMonthKey` | `resolveEarliestLoanReminder()` and `currentPeriod.monthKey` at `offset = 0` (validated by `assertValidBudgetResetDay`) |
| Header alerts | `alerts` (`loan_due` + `envelope_warning`) | `resolveEarliestLoanReminder()` and `getEnvelopeSnapshot` + `getEnvelopeAlertBanner` at `offset = 0` |
| Recent transactions | up to `5` `HomeRecentTransaction` items | `transactions` joined to `categories`, `loans`, `members` with no timeframe filter |

**Key invariants**:
- `netBalanceCents` always equals `incomeCents - outflowCents` for the selected `timeframe`.
- `outflowCents` includes both `expense` and `loan_payment` active transactions (`deletedAtMs IS NULL`).
- `this_year` and `this_month` boundaries use device local calendar midnight via `resolveLocalDateStart()` so transactions near midnight fall in the expected local day.
- `timeframe` defaults to `'all_time'` on app launch (stored in component or hook state, not persisted to SQLite).
- `HomeHeader` and all `design.md` color tokens remain unchanged.

**Security model**:
All reads remain scoped to the single local `household.id` authenticated by Spec `0004` (`useAuthStore`). No new network endpoints or permissions are introduced.

**Critical test scenarios**:
- Happy path: `getHomeDashboardSnapshot` with `timeframe: 'all_time'` sums all historical income and outflows, and switching to `'this_year'` or `'this_month'` narrows totals to local calendar boundaries while keeping `recentTransactions` across all history, verifies **AC-4**, **AC-7**.
- Privacy and layout: `NetBalanceCard` toggles masked `••••` values when the eye button is pressed, displays concise `Income` and `Expenses` inside the card, and omits `PeriodPickerSheet` and `SummaryPills` on Home, verifies **AC-2**, **AC-3**.
- Quick actions: tapping `Expense`, `Income`, `Scan Receipt`, and `Envelopes` in `HomeQuickActions` triggers `openQuickAddCreate('expense')`, `openQuickAddCreate('income')`, `openQuickAddScan()`, and `router.navigate('/(tabs)/budgets')`, verifies **AC-5**.
- Loan reminder and empty state: `LoanReminderBanner` renders between `HomeQuickActions` and `RecentTransactionsCard` when eligible, and zero transactions render the updated empty copy, verifies **AC-6**, **AC-7**.

## Build plan

1. Update `src/features/home/queries.ts` and `src/features/home/use-home-dashboard.ts` to compute `totalsByTimeframe` (`all_time`, `this_year`, `this_month`) in one SQLite pass, preserve `currentPeriodMonthKey`, `alerts`, and `assertValidBudgetResetDay`, and return the five latest transactions across all history, satisfies **AC-2**, **AC-4**, **AC-6**, **AC-7**.
2. Add `quickAddInitialAction` (`'scan' | null`) and `openQuickAddScan()` to `src/store/app-store.ts` (clearing it on all open/close/reset actions) and wire `QuickAddSheet` (`QuickAddSheetContent`) to open `ReceiptScannerModal` once `ready`, satisfies **AC-5**.
3. Add `eye`, `eyeOff`, `arrowUp`, and `arrowDown` to `src/components/ui/Icon.tsx`, build `NetBalanceCard` (with timeframe `Modal` selector and privacy mask) and `HomeQuickActions` in `src/features/home/components/`, update `HomeLoadingSkeleton`, and update `src/app/(tabs)/index.tsx` without `PeriodPickerSheet` or `SummaryPills`, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-5**, **AC-6**, **AC-7**.
4. Update and add Jest and RNTL tests in `__tests__/features/home/`, `__tests__/app/index.test.tsx`, `__tests__/features/budgets/budgets.test.ts`, and `__tests__/features/envelopes/envelope-components.test.tsx` covering timeframe queries, privacy toggle, quick action buttons, loan reminder dismissal, and empty states, satisfies **AC-1** to **AC-7**.

## Consequences

**Positive**:
- Home immediately shows true all time net balance without billing period confusion
- Concise income and expenses inside the hero card free vertical space so `Recent Transactions` is visible higher on screen
- Four quick action tiles make `Expense`, `Income`, `Scan Receipt`, and `Envelopes` one tap away

**Negative / tradeoffs**:
- Removing `Left in Envelopes` and `Ready to Assign` from Home means users must tap `Envelopes` (either in the quick actions row or bottom tab bar) to see envelope specific headroom
- Existing Home UI tests asserting `SummaryPills` or `PeriodPickerSheet` on Home must be rewritten for `NetBalanceCard` and `HomeQuickActions`

**Neutral**:
- `PeriodPickerSheet` and `getBudgetPeriodWindow()` remain in the codebase for the `Envelopes` tab
- `SummaryPills.tsx` and `SafeToSpendCard.tsx` can be removed or replaced once `NetBalanceCard` lands

## Follow-up

- [ ] Consider enrolling a new row in `docs/scope/scope.md` (Slice 9 or Slice 10) pointing to `docs/specs/0018-home-balance-card-quick-actions/index.md`
