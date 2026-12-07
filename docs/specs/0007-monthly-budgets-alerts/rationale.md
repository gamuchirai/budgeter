# 0007. Monthly budgets and alerts: rationale

## Context

Hearth families need a clear monthly view of how much they planned to spend in each category and how close they are to hitting those limits before the billing cycle ends. The foundation data model (`Spec 0003`) already created the `budgets` and `categories` tables, atomic `sync_outbox` writes, and basic `getBudgetProgressForPeriod()` queries, while the design foundation (`Spec 0002`) built `ProgressBar` with automatic emerald (`< 80%`), amber (`80% to 99%`), and coral (`>= 100%`) threshold colors.

However, four load bearing gaps remain before the `Budgets` tab can ship cleanly:
1. Spec `0003` uses deterministic composite budget IDs (`${householdId}_${categoryId}_${monthKey}`) and forbids updating soft deleted documents, which prevents a user from creating a budget again in the same month after deleting it.
2. In app alert behavior (top warning and overage banners, respect for `members.alert80PctEnabled`, and persistent per period dismissal with escalation from 80% to 100%) is undecided.
3. Unbudgeted expense categories, month to month setup (`Copy from last month`), and inline custom category creation during budget setup lack a concrete UX and data contract.
4. `Budgets` needs to stay in lockstep with `Home` (`Spec 0005`) on `budgetResetDay` period windows, `selectedPeriodOffset`, and `formatCurrencyCents()`.

## Options considered

### Option 1: Existing budgets schema with restorable soft deletes, local alert dismissals, and pure SQLite snapshot queries

Keep deterministic `${householdId}_${categoryId}_${monthKey}` budget IDs for conflict free offline merging, allow `upsertBudget()` and `firestore.rules` to restore a soft deleted `budgets` document back to `deletedAtMs == null`, store alert banner dismissals in a local only SQLite table (`budget_alert_dismissals`), and compute all budget progress, unbudgeted spending, and alert states dynamically via `getBudgetsScreenSnapshot()`.

**Pros**:
- Preserves offline multi device last write wins merging on `budgets` without duplicate category budgets per month.
- Deleting and re adding a budget in the same month works seamlessly instead of dead ending with a `CONSTRAINT_ERROR`.
- Keeping `budget_alert_dismissals` local to the device lets dismissals survive app restarts without adding sync chatter or altering synced `households` / `members` schemas.

**Cons**:
- Requires one small Drizzle SQLite migration (`budget_alert_dismissals`) and updating `truncateAllTables()` plus `firestore.rules`.
- Two members editing or deleting and re creating the exact same category budget while offline still resolve whole record last write wins.

### Option 2: Switch budgets primary keys to UUIDv4

Change `budgets.id` from `${householdId}_${categoryId}_${monthKey}` to random UUIDv4 values so deleting a budget leaves its tombstone untouched and creating a new budget for the same category and month inserts a new row.

**Pros**:
- Leaves the general `resource.data.deletedAtMs == null` rule in `firestore.rules` untouched.
- Keeps historical deleted budget IDs distinct from newly created ones.

**Cons**:
- Breaks Spec `0003`'s deterministic offline merge guarantee: two members creating a budget for `Groceries` in `2026-12` while offline would generate two different Firestore doc IDs and trigger a local SQLite partial unique index conflict when syncing.
- Still requires rewriting `makeBudgetId()`, `budgetDocSchema`, and `isValidBudget` in `firestore.rules`.

### Option 3: Keep Spec 0003 immutable and store dismissals in memory only

Leave `budgets` non restorable once soft deleted in a month (warning users in the delete dialog and suggesting editing the limit instead) and keep alert banner dismissal in Zustand memory only.

**Pros**:
- Zero SQLite schema migration and zero `firestore.rules` edits.
- Shortest initial implementation time.

**Cons**:
- Poor user experience: accidentally deleting a budget permanently blocks budgeting that category for the rest of the month.
- Dismissing an 80% warning banner resets on every cold restart, creating alert fatigue.

## Rationale

Option 1 solves the real product failure mode without sacrificing offline sync safety. Keeping the deterministic `${householdId}_${categoryId}_${monthKey}` ID preserves Spec `0003`'s conflict free last write wins merge when partners set budgets offline at the same time, while relaxing only `budgets` restoration in `upsertBudget()` and `firestore.rules` fixes the delete and recreate dead end cleanly. Storing `budget_alert_dismissals` in a tiny local SQLite table keeps banner dismissals persistent across restarts without polluting Firestore documents, and routing shared `currency` and `period` helpers through `src/lib/` keeps `Home`, `Loans`, and `Budgets` consistent.

For UI controls, React Native `Modal` sheets (`BudgetDetailSheet`, `BudgetFormSheet`, `CategoryFormModal`) plus numeric `TextInputField` inputs match Spec `0005` (`PeriodPickerSheet`, `TransactionPreviewSheet`) and Spec `0006` (`LoanFormModal`, `LoanDetailSheet`), avoiding native gesture sheet flakiness while keeping Quick Add's custom keypad dedicated to under 5 second transaction capture.

The shared reset day policy is `1..31`, with each month's boundary clamped to its last calendar day when needed. This keeps budget periods aligned with Home in Spec `0005` and avoids separate calendar rules in either screen. Both screens use the device's local time zone and the period start month for labels; distinct labels explain why Home's total household outflow can differ from Budgets' allocated spending.
