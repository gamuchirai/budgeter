# Hearth — Spec Skill Commands & EAS Android Click-for-Click Guide

> **Scope**: Covers every spec in [`docs/specs/`](specs/) (`0001` through `0014`) using the workflow skill commands from [`docs/scope/scope.md`](scope/scope.md) and each spec's `verify.md`.
> **Assumed setup**: Your EAS Android build is already installed and your dev server is already running. Redundant build/lint/typecheck/unit-test commands are omitted; only terminal/`adb` commands that directly trigger or prove a specific Acceptance Criterion on the running build are kept inline.

---

## 1. Verification Status & Skill Commands Overview

| Spec | Feature | Status in `scope.md` / `verify.md` | Skill Commands to Run Next | Mark Done In | Native EAS Android Verification |
|---|---|---|---|---|---|
| [0001](#spec-0001--stack--architecture) | Stack & architecture | `decide`, `scaffold`, `test` ticked; `verify.md` unchecked | `/check verify stack & architecture` (optional) · `/sync` | [verify.md](specs/0001-stack-architecture/verify.md) · [scope.md](scope/scope.md#L31-L37) | **Waiting for native verification** (dev client boot, native modules, no client API keys) |
| [0002](#spec-0002--design-system--ui-foundation) | Design system & UI foundation | `Test it` ticked; `Verify it` unticked (`verify.md`: 2 native UI checks `[ ]`) | `/check verify design system & UI foundation` | [verify.md](specs/0002-design-system-ui-foundation/verify.md) · [scope.md](scope/scope.md#L58-L69) | **Waiting for native verification** (`GlassBar` Android surface, `HeroGradientCard` glow, OS font scale `> 1.5x`, `__DEV__ = false`) |
| [0003](#spec-0003--data-model--local-sync) | Data model & local sync | `Verify it` & `Test it` ticked in `scope.md`; 2 edge checks `[ ]` in `verify.md` | `/check verify data model & local sync` (for remaining 2 edge items) · `/sync` | [verify.md](specs/0003-data-model-local-sync/verify.md) · [scope.md](scope/scope.md#L44-L56) | **Waiting for native verification** (reset day `29/30/31` + DST, corrupt sync doc handling, offline/online Android SQLite + Firestore) |
| [0004](#spec-0004--authentication--household-onboarding) | Auth & household onboarding (`GA`) | `Test it` ticked; `Verify it`, `Review it`, `Document it` unticked (`verify.md`: all 8 UI checks `[ ]`) | `/check verify authentication & household onboarding` · `/check review authentication & household onboarding` · `/document pr` (or `/document changelog`) | [verify.md](specs/0004-auth-household-onboarding/verify.md) · [scope.md](scope/scope.md#L85-L99) | **Waiting for native verification** (Google Sign-In, Magic Link, deep links, offline boot, onboarding, rate limits, wipe) |
| [0005](#spec-0005--navigation-shell--home-dashboard) | Navigation shell & Home dashboard | `Test it` ticked; `Verify it` unticked (`verify.md`: all `[ ]`) | `/check verify navigation shell & home dashboard` | [verify.md](specs/0005-navigation-shell-home-dashboard/verify.md) · [scope.md](scope/scope.md#L101-L112) | **Waiting for native verification** (tab bar, `+` FAB, Home Safe to Spend, period picker, loan banner, Recent, Family Hub trigger) |
| [0006](#spec-0006--quick-add-sheet--activity-ledger) | Quick Add sheet & Activity ledger | `Test it` ticked; `Verify it` unticked (`verify.md`: all `[ ]`) | `/check verify quick add sheet & activity ledger` | [verify.md](specs/0006-quick-add-activity-ledger/verify.md) · [scope.md](scope/scope.md#L116-L128) | **Waiting for native verification** (Quick Add keypad/chips/keyboard collapse, DatePicker, Activity search/filters/pagination, Detail Edit/Delete) |
| [0007](#spec-0007--monthly-budgets--alerts) | Monthly budgets & alerts | `Verify it` & `Test it` unticked (`verify.md`: all `[ ]`) | `/check verify monthly budgets & alerts` · `/test monthly budgets & alerts` | [verify.md](specs/0007-monthly-budgets-alerts/verify.md) · [scope.md](scope/scope.md#L132-L144) | **Waiting for native verification** (Budgets tab, summary, progress colors, alert banner dismiss/escalate, Detail/Form/Category modals, Copy from last month) |
| [0008](#spec-0008--loans-tracker--payment-logging) | Loans tracker & payment logging | `Verify it` & `Test it` unticked (`verify.md`: all `[ ]`) | `/check verify loans tracker & payment logging` · `/test loans tracker & payment logging` | [verify.md](specs/0008-loans-tracker-payment-logging/verify.md) · [scope.md](scope/scope.md#L148-L159) | **Waiting for native verification** (Loans tab, Add/Edit/Delete Loan, `Due soon`/`Overdue`/`Paid Off`, `Log Payment` & `Loan Payment` mode, Extra Principal, Overpay) |
| [0009](#spec-0009--centralized-user-action--feedback-logger) | Centralized user action & feedback logger | Cross-cutting standard; `verify.md` unchecked `[ ]` | `/check verify user action logger` · `/sync` | [verify.md](specs/0009-user-action-logger/verify.md) · [spec](specs/0009-user-action-logger/index.md) | **Waiting for native verification** (Metro dev logs, `adb logcat`, release `__DEV__ === false` suppression & redaction) |
| [0010](#spec-0010--ui-refinement--demo-parity) | UI refinement & demo parity | `Test it` ticked; `Verify it` unticked (`verify.md`: 9 native UI checks `[ ]`) | `/check verify ui refinement & demo parity` | [verify.md](specs/0010-ui-refinement-demo-parity/verify.md) · [scope.md](scope/scope.md#L163-L174) | **Waiting for native verification** (tab bottom clearance, FAB geometry, 320dp width, safe areas, Android IME keyboard reachability) |
| [0011](#spec-0011--family-hub--household-settings) | Family Hub & household settings | `Test it` ticked; `Verify it` unticked (`verify.md`: all `[ ]`) | `/check verify family hub & household settings` | [verify.md](specs/0011-family-hub-household-settings/verify.md) · [scope.md](scope/scope.md#L196-L207) | **Waiting for native verification** (per-member Earned/Spent, Former member, admin Copy/Share, Edit settings currency lock vs reset day, alert toggles, Retry Sync) |
| [0012](#spec-0012--receipt-ocr--parser-proxy) | Receipt OCR & parser proxy (`GA`) | `Test it` ticked & all 5 CLI checks `[x]` in `verify.md`; `Verify it`, `Review it`, `Document it` unticked (all 8 native UI checks `[ ]`) | `/check verify receipt ocr & parser proxy` · `/check review receipt ocr & parser proxy` · `/document pr` (or `/document changelog`) | [verify.md](specs/0012-receipt-ocr-parser-proxy/verify.md) · [scope.md](scope/scope.md#L178-L192) | **Waiting for native verification** (VisionCamera, ImagePicker, ML Kit OCR, PII redaction, `/parseReceipt`, regex fallback, foreign currency, `ReceiptViewerSheet`) |
| [0013](#spec-0013--receipt-details-sync--local-bill-reminders) | Receipt details sync & local bill reminders | **Proposed (`planned · needs a decision` in `scope.md`)** | `/architect receipt cloud storage & bill reminders` (to ratify) → `/develop receipt details sync and local bill reminders` → `/check verify` → `/test` | [spec](specs/0013-receipt-details-sync-bill-reminders.md) · [scope.md](scope/scope.md#L211-L214) | **Pending `/develop`** — planned procedure included below |
| [0014](#spec-0014--native-dependency-freeze--ota-updates) | Native dependency freeze & OTA updates | `Test it` ticked; `Verify it` unticked (`verify.md`: all `[ ]`) | `/check verify native dependency freeze & OTA updates` | [verify.md](specs/0014-ota-updates-native-dependency-lock/verify.md) · [scope.md](scope/scope.md#L71-L81) | **Waiting for native verification** (EAS Android build permissions, `FamilyHub` version/channel footer, `eas update` OTA, release Crashlytics PII scrubbing) |

> **Closing out after verification**: Once a feature's `/check verify` (and `/test`, plus `/check review` + `/document` for `GA` features `0004` and `0012`) passes, run **`/sync`** (or **`/scope`** to mark features `done`).
> **Note on superseded stubs**: Earlier specs (`0001`, `0005`) mention `apps/mobile/`, `QuickAddStubModal`, placeholder `Budgets`/`Loans`/`Activity` screens, `TransactionPreviewSheet`, and disabled `Sign Out` in `FamilyHubModal`. Subsequent specs (`0004`, `0006`, `0007`, `0008`, `0011`, `0012`, `0014`) replaced those with the live screens in root `src/`. The procedures below reflect the **current** app UI.

---

## Spec 0001 — Stack & Architecture

**Status**: `verify.md` has unchecked items (note `apps/mobile/` was moved to root and `@react-native-firebase/storage` was removed in Spec `0014`).
**Mark done in**: [0001/verify.md](specs/0001-stack-architecture/verify.md) · [0001/index.md](specs/0001-stack-architecture/index.md) · [scope.md (#1)](scope/scope.md#L31-L37)

### Skill Commands

- `/check verify stack & architecture` (optional runtime verification pass)
- `/sync` (reconcile `scope.md` / `AGENTS.md` when ready to mark `done`)

### EAS Android Build Click-for-Click Procedure

- **REQ-1 & REQ-2 (Expo Dev Client boot, NativeWind v4, native modules)**:
  1. Open Hearth on your Android device connected to your running Metro server.
  2. **Expected**: App boots cleanly without red-box native module errors (`expo-sqlite`, `@react-native-firebase/*`, `react-native-gesture-handler`, `react-native-reanimated`, `react-native-vision-camera`, `@react-native-ml-kit/text-recognition`, `@react-native-google-signin/google-signin`) and renders the NativeWind-styled `Sign in without a password` / `Hearth` hero card.
- **REQ-3 & REQ-6 (Zero model API keys in mobile bundle)**:
  1. Confirm no Gemini API keys exist in `src/` (only needed to satisfy REQ-6):
     ```powershell
     Select-String -Path "src\**\*" -Pattern "GEMINI_API_KEY|AIza" -SimpleMatch
     ```
  2. **Expected**: Zero matches returned.

---

## Spec 0002 — Design System & UI Foundation

**Status**: Automated checks (`typecheck`, `lint`, `npx jest`) and 4 dev-mode UI checks are `[x]` in `verify.md`. **Waiting for native Android verification** on `GlassBar` Android elevation/surface, `HeroGradientCard` shadow, OS font scale `> 1.5x`, and `__DEV__ === false` preview behavior.
**Mark done in**: [0002/verify.md](specs/0002-design-system-ui-foundation/verify.md) · [0002/index.md](specs/0002-design-system-ui-foundation/index.md) · [scope.md (#4)](scope/scope.md#L58-L69)

### Skill Commands

- **Next**: `/check verify design system & UI foundation`
- **Done**: `/architect design system & UI foundation`, `/develop design system & UI foundation`, `/test design system & UI foundation`

### EAS Android Build Click-for-Click Procedure

> **How to reach `/design-system`**: Sign in and complete onboarding so you land on `Home`, tap the top-right **avatar stack** (`Open Family Hub`), scroll to the bottom of `Family Hub`, and tap **`UI Showcase`** (visible only when `__DEV__ === true`).

- **AC-1 & AC-2 (Tokens, light mode lock, splash & adaptive icon)**:
  1. Launch Hearth from the Android launcher and observe the app icon and splash screen.
  2. Switch Android OS theme to **Dark theme** in Android `Settings > Display > Dark theme`, then reopen Hearth.
  3. **Expected**: Adaptive icon uses `#3B28CC` indigo background, splash shows `#F7F8FA` background, and Hearth stays strictly in light mode (`#F7F8FA` canvas, `#FFFFFF` cards).
- **AC-3 (Bundled `Manrope` & `Inter` fonts)**:
  1. Turn on **Airplane Mode** on Android, force-close Hearth, and cold-launch it.
  2. Open `Family Hub` → tap **`UI Showcase`** → scroll to **`Typography Scale & Tabular Figures`**.
  3. **Expected**: All `Manrope` (700/800) and `Inter` (400/500/600/700) weights render crisply offline and splash hides immediately.
- **AC-4 (Tabular numbers & `1.35x` display cap)**:
  1. On `/design-system`, scroll to **`Typography Scale & Tabular Figures`** and verify numeric columns align vertically (`tabular-nums`).
  2. Set Android font scale above `1.5x` (via Android `Settings > Display > Font size` to largest, or `adb shell settings put system font_scale 1.6`).
  3. Return to Hearth (`Home` Hero card and `/design-system` `hero` / `amountInput` / `title` text).
  4. **Expected**: Large display text (`Safe to Spend` hero `$...`, `Hearth Design System` title) caps at `1.35x` and does not clip inside cards, while body text scales with OS settings. Reset afterward (`adb shell settings put system font_scale 1.0`).
- **AC-5 & AC-6 (`>= 44pt` touch targets, all 18 primitives, `Toast` timer reset, `320dp` narrow fit)**:
  1. On `/design-system`, tap **`Save Expense`**, **`Pay`**, **`Quick add`**, **`Family Hub`** avatars, **`80% budget alerts`** toggle switch, and **`SegmentedControl`** tabs.
  2. Tap two toast-triggering buttons rapidly within `1.8s` (e.g., **`Save Expense`** then **`Pay`**).
  3. Optionally simulate `320dp` narrow width (`adb shell wm size` scaled to your density, reset afterward with `adb shell wm size reset`) and scroll through all sections.
  4. **Expected**: Every control responds cleanly (`>= 44pt` hit area), `Toast` slides down from top, updates its message, and auto-dismisses `1800ms` after the latest tap; `ChipGroup` scrolls horizontally and `SegmentedControl` stays on one line with zero horizontal overflow.
- **AC-7 & AC-8 (Android `GlassBar` & `HeroGradientCard` glow)**:
  1. Scroll `/design-system` to the bottom **`GlassBar`** preview (and inspect the main tab bar on `Home`).
  2. Inspect the top **`HeroGradientCard`** on `/design-system` and `Home`.
  3. **Expected**: Android `GlassBar` renders translucent `#FFFFFFE6` with `elevation: 8` shadow and `1px` `#EAECF0` top border (`70 + Math.max(insets.bottom, 14)` height); `HeroGradientCard` gradient (`#3B28CC` → `#5B46E8`) has an unclipped indigo glow around its rounded corners.
- **AC-9 (`__DEV__ === false` showcase gating)**:
  1. Open an EAS **`preview`** Android build (`__DEV__ === false`), sign in, and tap the top-right **avatar stack** to open `Family Hub`.
  2. Trigger the showcase route directly:
     ```powershell
     adb shell am start -a android.intent.action.VIEW -d "hearth://design-system" com.hearth.family
     ```
  3. **Expected**: **`UI Showcase`** button is hidden in `Family Hub`, and navigating to `/design-system` redirects cleanly to `/`.

---

## Spec 0003 — Data Model & Local Sync

**Status**: `verify.md` mostly `[x]` and `scope.md` ticked; **2 edge-case checks remain `[ ]`** plus end-to-end native Android offline/online sync verification. _(Note: Household callables were replaced by client Firestore transactions in `src/features/auth/household-tx.ts`.)_
**Mark done in**: [0003/verify.md](specs/0003-data-model-local-sync/verify.md) · [0003/index.md](specs/0003-data-model-local-sync/index.md) · [scope.md (#3)](scope/scope.md#L44-L56)

### Skill Commands

- **Remaining**: `/check verify data model & local sync` (to close the 2 remaining `[ ]` items in `verify.md`), then `/sync`
- **Done**: `/architect data model & local sync`, `/develop data model & local sync`, `/check verify data model & local sync`, `/test data model & local sync`

### EAS Android Build Click-for-Click Procedure

- **AC-1 & AC-2 (SQLite WAL persistence, atomic outbox, validation)**:
  1. Enable **Airplane Mode** on Android.
  2. Open Hearth → tap **`+`** → tap **`+25`** → tap **`Save Expense`**.
  3. Force-close Hearth completely from Android Recent Apps (`Swipe away`), then reopen Hearth while still offline.
  4. **Expected**: The `$25.00` expense appears immediately in `Home` `Recent` and `Activity`; opening `Family Hub` shows `Sync Status` = `offline` or `idle` with `Pending uploads: 1` (surviving app kill).
- **AC-3, AC-4, AC-5, AC-6 (Outbox flush, LWW sync, invalid incoming doc error, backoff)**:
  1. Turn **Wi-Fi / Mobile Data back ON**, return to Hearth (or pull down on `Home` to refresh / open `Family Hub` and watch `Sync Status`).
  2. **Expected**: `Pending uploads` drops to `0`, `Failed items: 0`, and `Last synced` updates to current time.
  3. On a **second device** (or Firestore Console), edit the same transaction's `title` with a newer `updatedAtMs`, and observe Device 1's `Activity` / `Recent`.
  4. **Expected**: Remote LWW winner updates Device 1 live without duplicate rows.
  5. _(Corrupt doc check from `verify.md`)_: In Firebase Console / Emulator, temporarily set `households/{householdId}.budgetResetDay = 0` (or `32`) on a test household, then pull to refresh on Android.
  6. **Expected**: Sync stops with visible error status (`Sync Status: error` in `Family Hub`) and `Home` displays the explicit **`Invalid household settings`** validation card rather than crashing or skipping the document. Restore `budgetResetDay` to `1..31` afterward.
- **AC-7 (Reset day `29/30/31` clamping & DST)**:
  1. In `Family Hub`, tap **`Edit`** next to `Household settings`, set **Budget reset day** to `31`, and tap **`Save Settings`**.
  2. On `Home`, tap the top-left **month pill** (`Month YYYY`) to open `PeriodPickerSheet` and scroll through all `13` periods (especially February in leap/non-leap years and March).
  3. **Expected**: Cycle captions clamp February to `Feb 28` / `Feb 29` (e.g., `Jan 31 to Feb 27`, then `Feb 28 to Mar 30`) with zero gaps or overlaps, returning to day `31` in 31-day months.
- **AC-8 (`wipeLocalData()` on sign-out / eviction)**:
  1. Open `Family Hub` → tap **`Sign Out`**.
  2. Sign in with a **different** Google/Email account and complete onboarding or inspect `Home` / `Activity`.
  3. **Expected**: Zero transactions, budgets, loans, or sync counts from the previous account remain on device.
- **AC-9 & AC-10 (Spark-plan household transactions & live Firestore Security Rules)**:
  1. Verified on live Firestore when creating/joining households in Spec `0004` below; if you want to verify `firestore.rules` directly against the emulator:
     ```powershell
     npx firebase-tools emulators:exec --only firestore "npm --prefix functions exec jest -- __tests__/firestore-rules.test.ts"
     ```

---

## Spec 0004 — Authentication & Household Onboarding

**Status**: Automated Jest & Functions tests are `[x]` in `verify.md`; **all 8 native UI/manual items remain `[ ]`** waiting for EAS Android build verification.
**Mark done in**: [0004/verify.md](specs/0004-auth-household-onboarding/verify.md) · [0004/index.md](specs/0004-auth-household-onboarding/index.md) · [scope.md (#5)](scope/scope.md#L85-L99)

### Skill Commands

- **Next (`GA` tier)**:
  1. `/check verify authentication & household onboarding`
  2. `/check review authentication & household onboarding`
  3. `/document pr` (or `/document changelog` / `/document release-note`)
  4. `/sync`
- **Done**: `/architect authentication & household onboarding`, `/develop authentication & household onboarding`, `/test authentication & household onboarding`

### EAS Android Build Click-for-Click Procedure

- **AC-1 (Google Sign-In on Android)**:
  1. Start signed out on `/(auth)/sign-in`.
  2. Tap **`Continue with Google`**.
  3. First cancel the Google account chooser (`Back` / tap outside).
  4. **Expected**: Benign cancellation—no crash, no scary error banner, stays on Sign In.
  5. Tap **`Continue with Google`** again and select a Google account.
  6. **Expected**: Play Services check succeeds, Firebase signs in, and app routes to `/(onboarding)` (new user) or `/(tabs)` (existing household user).
- **AC-2 (Email Magic Link cooldown, same-device & cross-device `/auth/link`)**:
  1. On Sign In, tap **`Email address`**, type your email (e.g. `test@example.com`), and tap **`Send Magic Link`**.
  2. **Expected**: Toast `"Sign-in link sent to ..."`, screen switches to **`Check your inbox`**, and button reads **`Resend in 60s`** (disabled during 60s countdown).
  3. Tap **`Use a different email`** → **Expected**: Returns to the email form.
  4. Submit your email again, open your email app on the **same Android device**, and tap the sign-in link.
  5. **Expected**: Opens Hearth `/auth/link` and signs in automatically without asking for email again.
  6. _(Cross-device test)_: Send a Magic Link from Android Device A, forward/open that link on Android Device B (or clear app data on Device A before tapping the link).
  7. **Expected**: `/auth/link` prompts for **`Email address`** + **`Complete Sign In`**; enter the email and tap **`Complete Sign In`** → signs in cleanly.
- **AC-3 (Firebase Hosting redirect & Android App Links)**:
  1. Open Chrome on Android and visit `https://<your-project>.firebaseapp.com/join/ABCD23` and `https://<your-project>.firebaseapp.com/auth/link?oobCode=test`.
  2. **Expected**: Hosting page preserves query params, auto-redirects to `hearth://...`, and renders a manual **Open Hearth** link button.
- **AC-4 (Offline cold launch `ready`)**:
  1. Complete onboarding so you are on `Home`.
  2. Turn on **Airplane Mode**, force-close Hearth, and relaunch Hearth.
  3. **Expected**: Transitions straight to `Home` (`ready`) immediately with local household, member, and `Recent` data visible offline.
- **AC-5 & AC-6 (Create Household + reset day `31` + Invite Family `Share Invite Link`)**:
  1. Sign in with a fresh account with no household (`Welcome to Hearth` screen, `Create Household` tab selected).
  2. Enter **`Your display name`**, tap one of the 8 **avatar color** swatches, enter **`Household name`** (e.g. `Test Family`), select currency **`MAD`** (or **`USD`**), tap **`+`** on **`Monthly budget reset day (1 to 31)`** up to **`31`**, and tap **`Create Household`**.
  3. **Expected**: Transitions to **`Invite your family`** showing a 6-character code (from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`), **`Share Invite Link`**, and **`Continue to Hearth`**.
  4. Tap **`Share Invite Link`**.
  5. **Expected**: Native Android Share sheet opens containing the 6-char code and `https://<linkHost>/join/<code>`. Dismiss the share sheet, then tap **`Continue to Hearth`** → transitions through `Setting up your household` to `Home`.
- **AC-7 (Deep link `/join/[code]` while signed out vs invalid vs already in household)**:
  1. While **signed out**, trigger a valid deep link into the running app:
     ```powershell
     adb shell am start -a android.intent.action.VIEW -d "hearth://join/ABCD23" com.hearth.family
     ```
  2. **Expected**: Redirects to Sign In showing badge **`Invite ABCD23 ready`**. Sign in with a new account → Onboarding opens directly on **`Join Household`** with `ABCD23` prefilled!
  3. While **signed in and `ready`** in a household, run the same `adb shell am start` command.
  4. **Expected**: Opens **`Already in a household`** card with **`Go Home`** and **`Sign Out`** buttons.
  5. Test an invalid code (`adb shell am start -a android.intent.action.VIEW -d "hearth://join/12" com.hearth.family`) → **Expected**: Opens **`Invalid invite link`** with manual **`Invite code`** input, **`Continue`**, and **`Go Home`**.
- **AC-8 (`bootstrap_error` recovery)**:
  1. Sign in with an existing household user on a fresh install/cleared storage, then turn ON **Airplane Mode** right before tapping Sign In / during `Setting up your household` (or block Firestore temporarily).
  2. **Expected**: Shows **`Sync paused`** (`bootstrap_error`) with **`Retry Sync`** and **`Sign Out`** buttons (does NOT drop back to Create/Join). Restore network and tap **`Retry Sync`** → completes bootstrap to `Home`.
- **AC-9 (5-attempt join rate limiting)**:
  1. On a new account in **`Join Household`**, enter a nonexistent 6-char code (e.g. `ZZZZ99`) and tap **`Join Household`** **5 times**.
  2. Tap **`Join Household`** a **6th time** (even with a valid code) within 15 minutes.
  3. **Expected**: Attempts 1–5 return not-found; attempt 6 fails immediately with rate-limited error (`joinRateLimits/{uid}` enforced by `firestore.rules`).
- **AC-10 (Sign Out, UID switch, & mid-session revocation)**:
  1. On `Home`, open **`Family Hub`** → tap **`Sign Out`** → **Expected**: Returns cleanly to Sign In; local SQLite is wiped.
  2. _(Revocation)_: While Device A is `ready` on `Home`, have an admin remove Device A's member (or delete `users/{uid}` in Firestore Console) while Device A is online.
  3. **Expected**: `onMembershipRevoked` triggers `wipeLocalData()` and routes Device A cleanly to `/(onboarding)` without leaving old data behind.

---

## Spec 0005 — Navigation Shell & Home Dashboard

**Status**: `Test it` ticked in `scope.md`; `Verify it` unchecked and `verify.md` items `[ ]`. **Waiting for native Android verification**. _(Note: `+` now opens the live `QuickAddSheet` from Spec `0006`, `Budgets`/`Loans`/`Activity` are live tabs, row taps open `TransactionDetailSheet`, and `AvatarStack` opens the live `Family Hub` from Spec `0011`.)_
**Mark done in**: [0005/verify.md](specs/0005-navigation-shell-home-dashboard/verify.md) · [0005/index.md](specs/0005-navigation-shell-home-dashboard/index.md) · [scope.md (#6)](scope/scope.md#L101-L112)

### Skill Commands

- **Next**: `/check verify navigation shell & home dashboard`
- **Done**: `/architect navigation shell & home dashboard`, `/develop navigation shell & home dashboard`, `/test navigation shell & home dashboard`

### EAS Android Build Click-for-Click Procedure

- **AC-1 (`HearthTabBar` 4 tabs + elevated `+` FAB)**:
  1. Sign in and land on `Home`.
  2. Tap **`Budgets`**, **`Loans`**, **`Activity`**, and **`Home`** along the bottom `GlassBar`.
  3. From any tab (e.g. `Loans`), tap the elevated centered **`+`** circle button.
  4. **Expected**: Tabs switch instantaneously; tapping **`+`** opens `QuickAddSheet` above the tab bar without navigating away from the active tab. Dismiss the sheet (`Close Quick Add` or swipe down).
- **AC-2 & AC-3 (Hero `Safe to Spend`, fallback modes, zero pills, overspend)**:
  1. On a fresh period with **0 budgets** and **0 income**: check `Home` Hero card and `Income` / `Expenses` pills.
     - **Expected**: Shows `$0.00 left` (`¥0 left` in `JPY`), `"Add a budget or log income to track safe to spend"`, and zero pills have no `+` or `-` signs.
  2. Log an **Income** of `$2,000.00` (tap **`+`** → **`Income`** → `2000` → **`Save Income`**).
     - **Expected**: Hero updates to `$2,000.00 left` (`$0.00 spent of $2,000.00 income` fallback) and `Income` pill shows `+$2,000.00`.
  3. Add a budget in `Budgets` (e.g. `$500.00`), then log an **Expense** of `$620.00` (more than budget) and/or a **Loan Payment** in `Loans`.
     - **Expected**: Hero uses `totalBudgetedCents` (`$500.00`), includes both `expense + loan_payment` in `spent` and `Expenses` pill, shows **`$120.00 over`** in white text, and clamps the Hero progress bar at `100%`.
- **AC-4 (`PeriodPickerSheet` 13 periods & cycle captions)**:
  1. Set `Budget reset day` > 1 (e.g. `15` or `31` in `Family Hub` → `Edit`).
  2. On `Home`, tap the top-left **month pill** (`Month YYYY` with chevron).
  3. **Expected**: Opens `PeriodPickerSheet` listing **13 periods** (current + 12 past) with exact inclusive cycle captions (e.g. `Dec 15 to Jan 14`).
  4. Tap a past period (e.g. last month).
  5. **Expected**: Sheet closes; Hero card, `Income`/`Expenses` pills, and `Recent` update together for that period, and any `LoanReminderBanner` hides on past periods. Switch back to the current period (`offset = 0`).
- **AC-5 (`LoanReminderBanner` due/overdue, `Dismiss`, & `Pay`)**:
  1. Create an active loan in `Loans` with `Minimum Monthly Payment` `$420.00` and `Due day` equal to today (or 2 days from today) so it appears on `Home`.
  2. Return to `Home` (current period).
  3. **Expected**: `LoanReminderBanner` renders `<Loan Name> · $420.00 due ...`.
  4. Tap **`Pay`** on the banner → **Expected**: Opens `QuickAddSheet` directly in **`Loan Payment`** mode with that loan and `420` prefilled. Close without saving.
  5. Tap **`Dismiss`** on the banner → **Expected**: Banner hides for the current `monthKey` across the household (stays hidden after app restart).
- **AC-6 (`Recent` 5-row cap, soft-delete fallbacks, `See all`, empty copy)**:
  1. On `Home`, inspect **`Recent`** when there are `> 5` transactions in the period.
  2. **Expected**: Shows at most **5 rows** with local labels (`Today`, `Yesterday`, `MMM D`, `MMM D, YYYY`).
  3. Tap **`See all`** → **Expected**: Navigates to `Activity` tab. Return to `Home`.
  4. Tap any row in `Recent` → **Expected**: Opens `TransactionDetailSheet`.
  5. Switch to an empty past period via the month pill → **Expected**: Shows `"No transactions this period"` and `"Tap + below to log your first expense or income"`.
- **AC-7 (`AvatarStack` → `Family Hub`)**:
  1. Tap the top-right **avatar stack** (`Open Family Hub`).
  2. **Expected**: Opens `Family Hub` modal showing household name, members, sync status, `Sign Out`, and (in dev builds) `UI Showcase`. Tap **`Close Family Hub`**.
- **AC-8 (Pull-to-refresh & reactive refresh)**:
  1. Pull down on `Home` (`RefreshControl`).
  2. **Expected**: Spinner shows briefly, triggers non-blocking `syncEngine.pullAndFlush(...)`, and refreshes totals from SQLite without blocking the UI.

---

## Spec 0006 — Quick Add Sheet & Activity Ledger

**Status**: `Test it` ticked in `scope.md`; `Verify it` unchecked and `verify.md` items `[ ]`. **Waiting for native Android verification**.
**Mark done in**: [0006/verify.md](specs/0006-quick-add-activity-ledger/verify.md) · [0006/index.md](specs/0006-quick-add-activity-ledger/index.md) · [scope.md (#7)](scope/scope.md#L116-L128)

### Skill Commands

- **Next**: `/check verify quick add sheet & activity ledger`
- **Done**: `/architect quick add sheet & activity ledger`, `/develop quick add sheet & activity ledger`, `/test quick add sheet & activity ledger`

### EAS Android Build Click-for-Click Procedure

- **AC-1 (Create & Edit entry points)**:
  1. Tap the centered **`+`** button on `HearthTabBar`.
  2. **Expected**: `QuickAddSheet` opens in create mode over the current tab with **`Expense`**, **`Income`**, and **`Loan Payment`** segments (`Loan Payment` added in Spec `0008`, `Scan receipt` in Spec `0012`). Most recent active category and current member are preselected.
- **AC-2 (Custom keypad, quick chips, `999,999,999` clamp, `JPY`, OS keyboard collapse)**:
  1. In `USD` household (`Expense` mode), tap keypad digits `1`, `2`, `.`, `5` → **Expected**: Displays `$12.5` (preserving `.` / `.X`), formatted with `tabular-nums`. Clear back with backspace.
  2. Tap **`+25`** twice → **Expected**: Additively updates to `$50.00`.
  3. Type `9999999` then tap **`+100`** → **Expected**: Clamps at max minor units (`999,999,999`) and shows Toast **`"Maximum amount reached"`** above the sheet. Clear back.
  4. Tap **`Merchant or source`** text field → **Expected**: Android OS keyboard opens and the custom numeric keypad collapses so fields stay visible. Dismiss keyboard / tap outside → custom numeric keypad restores.
  5. _(Currency `JPY` check)_: In an empty household set `Base currency` to `JPY` in `Family Hub`, open **`+`** → **Expected**: `.` key is omitted and quick chips read **`+500`**, **`+1000`**, **`+5000`**, **`+10000`**.
- **AC-3 (`DatePickerSheet` & member chips)**:
  1. Tap the **`Today`** date chip inside `QuickAddSheet`.
  2. **Expected**: `DatePickerSheet` switches in cleanly showing 7 Sunday-start columns with future dates disabled (`44pt` cells, fits `320dp`).
  3. Tap **`Yesterday`** (or any past calendar day) → **Expected**: Sheet switches back to `QuickAddSheet` with date chip updated to `Yesterday` (stamps local noon `12:00:00.000` on save).
- **AC-4 (Zero validation & fast `<5s` save)**:
  1. Ensure amount is `$0`, tap **`Save Expense`**.
  2. **Expected**: Toast **`"Enter an amount first"`** appears above the sheet and sheet remains open.
  3. Tap **`+25`** and immediately tap **`Save Expense`** (even tapping twice rapidly).
  4. **Expected**: Double-tap lock prevents duplicates; saves once with `title` defaulted to selected category name, `note = null`, closes sheet, and shows Toast **`"Saved to Activity"`**.
- **AC-5 & AC-6 (`Activity` search, filters, `MemberFilterSheet`, pagination)**:
  1. Tap **`Activity`** tab.
  2. Tap **`Search`** (`Search merchant, note, category...`), type `"100%"` then clear, then type `"groceries"` (wait `150ms` debounce).
  3. **Expected**: Special characters `%` / `_` match literally; active category/title/note/member matches display under local day headers (`Today`, `Yesterday`, `MMM d, yyyy`).
  4. Tap filter chips **`Expenses`**, **`Income`**, **`Loans`**, **`Has Receipt`**, and **`All`**.
  5. Tap **`Everyone`** chip → select a member in `MemberFilterSheet` → **Expected**: Filters to that member.
  6. Filter to an unmatched query (e.g. `"zzzznonexistent"`) → **Expected**: Shows **`"No matching transactions"`** and **`Clear filters`** button; tap **`Clear filters`** to reset search, filter chip, and member filter.
  7. _(Pagination if > 50 rows exist)_: Scroll down past 50 items → **Expected**: Loads next batch smoothly without resetting scroll.
- **AC-7 & AC-8 (`TransactionDetailSheet`, `Edit`, inline `Delete`, `Toast` layering)**:
  1. Tap any `expense` or `income` row in `Activity` or `Home` `Recent`.
  2. **Expected**: `TransactionDetailSheet` opens showing amount, title, category badge, date badge, attributed member (and creator if different), and receipt summary if attached.
  3. Tap a `loan_payment` row → **Expected**: **`Edit`** button is hidden on `loan_payment` rows. Close and open an `expense` row again.
  4. Tap **`Edit`** → **Expected**: Detail sheet closes and `QuickAddSheet` opens prefilled. Tap **`Add note`**, type `"Weekly shop"`, keep date unchanged, and tap **`Save Expense`** (update).
  5. **Expected**: Past timestamp is preserved, sheet closes, Toast **`"Transaction updated"`** renders above portal.
  6. Reopen that row → tap **`Delete`** → tap **`Confirm Delete`**.
  7. **Expected**: Soft-deletes row, closes sheet, removes row from `Activity`/`Recent`, and shows Toast **`"Transaction deleted"`**.

---

## Spec 0007 — Monthly Budgets & Alerts

**Status**: `Verify it` and `Test it` unchecked in `scope.md`; `verify.md` unchecked `[ ]`. **Waiting for native Android verification**.
**Mark done in**: [0007/verify.md](specs/0007-monthly-budgets-alerts/verify.md) · [0007/index.md](specs/0007-monthly-budgets-alerts/index.md) · [scope.md (#8)](scope/scope.md#L132-L144)

### Skill Commands

- **Next**:
  1. `/check verify monthly budgets & alerts`
  2. `/test monthly budgets & alerts` (unticked in `scope.md` — run to confirm/tick)
- **Done**: `/architect monthly budgets & alerts`, `/develop monthly budgets & alerts`

### EAS Android Build Click-for-Click Procedure

- **AC-1, AC-3, AC-9 (Empty summary card, `Copy from last month`, & Firestore budget restore rule)**:
  1. Open **`Budgets`** tab on a period with zero budgets (and zero budgets in the previous month first, if starting fresh).
  2. **Expected**: Top summary card renders `$0.00 of $0.00 allocated`, `"N days left"`, and zero-budget empty state.
  3. _(Copy flow)_: Create at least 1 budget in last month (tap month pill → select offset `-1` → **`+ New Budget`** → save), then switch back to the current month (`offset = 0`).
  4. **Expected**: **`Copy from last month`** CTA appears. Tap **`Copy from last month`** → **Expected**: Copies missing active categories, updates summary card, and shows Toast **`"Copied N budgets"`** (or `"Copied 1 budget"`).
  5. _(Optional emulator check for AC-1 restore rule)_:
     ```powershell
     npx firebase-tools emulators:exec --only firestore "npm --prefix functions exec jest -- __tests__/budgets-rules.test.ts"
     ```
- **AC-2 (Period switcher & reset day clamping)**:
  1. On **`Budgets`**, tap the period pill (`Month YYYY`).
  2. Select a past period (`offset = -1`).
  3. **Expected**: Summary reads **`"Period ended"`**, alert banner is hidden on past periods, and if `budgetResetDay = 31`, February range captions clamp to Feb 28/29. Switch back to current period (`offset = 0`).
- **AC-4 & AC-6 (Thresholds, badges, sort order, `Unbudgeted spending`, Home vs Budgets)**:
  1. Create or adjust 4 budgets + expenses in the current period so:
     - `Dining` is at `115%` (`$100` limit, `$115` spent)
     - `Utilities` is at `100%` (`$100` limit, `$100` spent)
     - `Groceries` is at `95%` (`$100` limit, `$95` spent)
     - `Transport` is at `29%` (`$100` limit, `$29` spent)
     - Plus log an expense in an unbudgeted category (e.g. `Kids` `$40`) and a loan payment (`$50`).
  2. Open **`Budgets`**.
  3. **Expected**:
     - Cards sort in exact order: `Dining` (`115% used`, **`Over budget`** danger badge, coral bar, `$15.00 over`), `Utilities` (`100% used`, **`At limit`** danger badge, coral bar, `$0.00 left`), `Groceries` (`95% used`, **`Near limit`** warning badge, amber bar, `$5.00 left`), `Transport` (`29% used`, emerald bar, `$71.00 left`).
     - Summary card `allocated` spend excludes `Kids` (`$40`) and the loan payment (`$50`), while `Home` `Expenses` includes all of them.
     - Below budgeted cards, **`Unbudgeted spending`** lists `Kids` `$40.00` with a **`Set budget`** button. Tap **`Set budget`** → opens `BudgetFormSheet` preselected to `Kids`. Close it.
- **AC-5 (Alert banner dismissal & escalation)**:
  1. Ensure no category is `>= 100%` and at least one category is `80%–99%` (e.g. `85%`), with `80% budget alert` ON in `Family Hub`.
  2. On **`Budgets`** (`offset = 0`), inspect the top amber banner **`"Budget warning: ... near limit (80%+)"`**.
  3. Tap **`Dismiss`** (`X`), switch to `Home` and back (and force-close & relaunch Hearth).
  4. **Expected**: Warning banner stays dismissed across tab switches and restarts.
  5. Log an expense via **`+`** pushing a budgeted category to `>= 100%`, then return to **`Budgets`**.
  6. **Expected**: Banner reappears in coral **`"Budget alert: ... at or over limit"`** styling (escalation from `warning` to `over`).
- **AC-7 & AC-8 (`BudgetDetailSheet`, `BudgetFormSheet`, `CategoryFormModal`, `JPY`)**:
  1. Tap any budgeted category card (e.g. `Groceries`).
  2. **Expected**: `BudgetDetailSheet` opens showing progress bar, up to 100 period expenses, **`Edit Limit`**, and **`Delete`** button.
  3. Tap **`Edit Limit`** → **Expected**: Detail modal closes before `BudgetFormSheet` opens with plain digit limit prefilled (`"100.00"`). Change limit and tap **`Save Budget`** → Toast **`"Budget saved"`**.
  4. Reopen that card → tap **`Delete`** → tap **`Confirm Delete`** → Toast **`"Budget deleted"`**.
  5. Tap **`+ New Budget`** → type `250.00` into **`Monthly budget limit`** → tap **`New category`**.
  6. **Expected**: `BudgetFormSheet` closes and `CategoryFormModal` opens. Type `"Groceries"` (existing duplicate) → tap **`Save Category`** → **Expected**: Inline error rejects duplicate name.
  7. Change **`Category name`** to `"Pet Care"`, tap emoji `🐾`, tap a color swatch, tap **`Save Category`**.
  8. **Expected**: Toast **`"Category added"`**, `CategoryFormModal` closes, `BudgetFormSheet` reopens with `Pet Care` selected and **`250.00`** still intact! Tap **`Save Budget`**.
  9. _(JPY check)_: In a `JPY` household, open **`+ New Budget`** → **Expected**: Input uses `number-pad` (integers only, rejects decimals) and formats `¥0 left`.
- **AC-10 (`320dp` width & `44pt` targets)**:
  1. Test `Budgets` at `320dp` (`adb shell wm size ...` then `adb shell wm size reset`) → **Expected**: No horizontal overflow, tabular numbers align cleanly, and all buttons/cards are easily tappable.

---

## Spec 0008 — Loans Tracker & Payment Logging

**Status**: `Verify it` and `Test it` unchecked in `scope.md`; `verify.md` unchecked `[ ]`. **Waiting for native Android verification**.
**Mark done in**: [0008/verify.md](specs/0008-loans-tracker-payment-logging/verify.md) · [0008/index.md](specs/0008-loans-tracker-payment-logging/index.md) · [scope.md (#9)](scope/scope.md#L148-L159)

### Skill Commands

- **Next**:
  1. `/check verify loans tracker & payment logging`
  2. `/test loans tracker & payment logging` (unticked in `scope.md` — run to confirm/tick)
- **Done**: `/architect loans tracker & payment logging`, `/develop loans tracker & payment logging`

### EAS Android Build Click-for-Click Procedure

- **AC-1 (Empty loans state & summary card)**:
  1. Open **`Loans`** tab when zero loans exist.
  2. **Expected**: Header shows `Loans & Debt` and **`+ Add Loan`**, summary card shows `$0.00` remaining and `$0.00` paid this month, and empty card shows **`No loans tracked yet`** + **`Add your first loan`** CTA.
- **AC-2 & AC-3 (`LoanFormModal`, `Due soon` / `Overdue` / 3-tier sort)**:
  1. Tap **`+ Add Loan`** (or **`Add your first loan`**).
  2. Fill **`Loan Name`**: `Car Loan`, **`Lender (optional)`**: `Chase Auto`, select icon `🚗`, **`Original Principal`**: `12000`, set **`Due Day`** using **`+`**/`-` to `3` days from today, **`Minimum Monthly Payment`**: `420`, **`APR %`**: `5.49`, then tap **`Add Loan`**.
  3. **Expected**: Toast confirmation, `Loans & Debt` shows `Car Loan` with **`Due soon`** warning badge, `$12,000.00` remaining, `0% paid off`, emerald bar, and `Next: $420.00 · Due ...`.
  4. Add 2 more loans: one due yesterday (overdue → **`Overdue`** danger badge), and one paid off (`$0` remaining, see AC-6).
  5. **Expected**: Cards sort in 3 tiers: unpaid (`Overdue` / `Due soon` / `upcoming`) by due date, then `paid_this_cycle`, then `Paid Off` by name. Fits `320dp` width cleanly.
- **AC-4 (`LoanDetailSheet`, `Edit Loan`, `Delete Loan`)**:
  1. Tap the `Car Loan` card.
  2. **Expected**: `LoanDetailSheet` displays `Original principal`, `Remaining principal`, `Paid to date`, `Lender`, `APR`, `Due day`, `Next due date`, and **`No payments logged yet`** (or recent `loan_payment` rows).
  3. Tap **`Edit Loan`** → **Expected**: `LoanDetailSheet` closes *before* `LoanFormModal` opens. Clear **`Lender (optional)`** to blank and tap **`Save Loan`**. Reopen detail → **`Lender`** displays **`Not set`**.
  4. _(Delete check later after logging a payment)_: Tap **`Delete Loan`** → tap **`Confirm Delete`** → **Expected**: Loan disappears from `Loans & Debt`, while historical `loan_payment` rows remain in `Paid this month` summary and `Activity`.
- **AC-5, AC-6, AC-7 (`Log Payment`, `Extra Principal Payment`, overpayment, `Home` banner clear)**:
  1. Tap **`Log Payment`** on the `Car Loan` card (or **`Pay`** on `Home`'s `LoanReminderBanner`).
  2. **Expected**: `QuickAddSheet` opens directly in **`Loan Payment`** mode with `Car Loan` selected and `420` prefilled.
  3. Toggle **`Extra Principal Payment`** ON, then tap **`Save Payment`** (or **`Log Payment`**).
  4. **Expected**: Toast **`"Payment logged"`**; `Car Loan` remaining drops by `$420.00` (`$11,580.00`), footer reads **`Paid this cycle · Next ...`**, `Home` reminder banner for `Car Loan` clears, and `Activity` records **`Car Loan (Extra)`**.
  5. Tap **`Log Payment`** again and enter an amount **smaller** than remaining (leaving `$1.00` left, so `remainingPrincipalCents > 0`) → **Expected**: Payoff percentage caps at **`99% paid off`** while `remaining > 0`.
  6. Tap **`Log Payment`** again and enter an amount **greater** than remaining principal (overpayment) → **Expected**: Remaining clamps at **`$0.00`**, badge switches to **`Paid Off`**, **`100% paid off`**, and button changes to **`Paid in full`**.
- **AC-8 (`JPY` keypad in Loan Payment mode & due day `31` clamping)**:
  1. In a `JPY` household, open **`+`** → switch to **`Loan Payment`** → **Expected**: `.` key is omitted and quick chips scale to `+500..+10000`.
  2. Create a loan with `Due Day = 31` → check `Next due date` in `LoanDetailSheet` during a 28/29/30-day month → **Expected**: Clamps cleanly to the last day of that month (and appends `, YYYY` if the next due date crosses into next year).

---

## Spec 0009 — Centralized User Action & Feedback Logger

**Status**: `verify.md` unchecked `[ ]`. **Waiting for native Android Metro + `adb logcat` + release build verification**.
**Mark done in**: [0009/verify.md](specs/0009-user-action-logger/verify.md) · [0009/index.md](specs/0009-user-action-logger/index.md) (cross-cutting standard; tracked via `/sync` in [AGENTS.md](../AGENTS.md))

### Skill Commands

- **Next**: `/check verify user action logger` · `/sync`

### EAS Android Build Click-for-Click Procedure

- **Dev Build Metro + `adb logcat` Visibility (`__DEV__ === true`)**:
  1. Connect your Android device via USB (with USB Debugging enabled) and filter React Native logs (required by Spec `0009` `verify.md`):
     ```powershell
     adb logcat *:S ReactNative:V ReactNativeJS:V
     ```
  2. On the Android app, perform: Sign In → Create/Join Household → tap **`+`** → tap **`+25`** → **`Save Expense`** → switch to `Budgets` → save a budget → switch to `Loans` → log a payment.
  3. **Expected**: Both your running Metro terminal and `adb logcat` print structured `[<scope>][<kind>] <message>` lines (`action`, `feedback`, `state`, `debug` with SQLite/sync timings) with unmasked dev metadata.
- **Release Build Suppression & PII Redaction (`__DEV__ === false`)**:
  1. On an EAS **`preview`** Android build (`__DEV__ === false`), watch `adb logcat *:S ReactNative:V ReactNativeJS:V`.
  2. Perform normal flows (add expense, save budget) AND trigger a warning/error (e.g. submit invalid invite code `ZZZZ99` or tap `Save Expense` offline with invalid state / sign-in error).
  3. **Expected**: `action`, `feedback`, `state`, and `debug` logs are completely suppressed in `logcat`; only `warn` and `error` lines appear, with sensitive keys (`email`, `merchant`, `amountCents`, `oobCode`, `inviteCode`, `note`, `uid`, URL query values) replaced by `[REDACTED]`.

---

## Spec 0010 — UI Refinement & Demo Parity

**Status**: `typecheck`, `lint`, `jest --runInBand`, and 4 helper checks are `[x]` in `verify.md`. **9 native UI/manual items remain `[ ]`** waiting for Android/iOS device verification.
**Mark done in**: [0010/verify.md](specs/0010-ui-refinement-demo-parity/verify.md) · [0010/index.md](specs/0010-ui-refinement-demo-parity/index.md) · [scope.md (#13)](scope/scope.md#L163-L174)

### Skill Commands

- **Next**: `/check verify ui refinement & demo parity`
- **Done**: `/architect ui refinement & demo parity`, `/develop ui refinement & demo parity`, `/test ui refinement & demo parity`

### EAS Android Build Click-for-Click Procedure

- **AC-1 & AC-3 (Tab clearance & Android `GlassBar` `16pt` floor)**:
  1. Populate `Home` (5 recent items), `Budgets` (5+ categories), `Loans` (3+ loans), and `Activity` (15+ transactions).
  2. Open each of the 4 tabs and scroll all the way to the very bottom item.
  3. **Expected**: The final card/row scrolls cleanly above `GlassBar` and the raised `+` button with no clipped text or blocked tap targets.
  4. Test on both Android **Gesture navigation** (bottom inset `> 0`) and **3-button navigation** (`Settings > System > Navigation mode`, bottom inset `0` or nav bar) → **Expected**: `GlassBar` keeps at least `16pt` bottom padding floor and translucent `#FFFFFFE6` surface.
- **AC-2 (Elevated `+` FAB geometry & touch area)**:
  1. Visually inspect the centered **`+`** button in `HearthTabBar` on `Home`, `Budgets`, `Loans`, and `Activity`.
  2. Tap the **top half** of the `+` circle (the `30pt` protruding above `GlassBar`).
  3. **Expected**: `60pt` circle with `4pt` `#F7F8FA` canvas ring and indigo shadow renders cleanly above `GlassBar` with zero clipping, and tapping the protruding top half opens `QuickAddSheet`.
- **AC-4 & AC-6 (`320dp` narrow viewport, `44pt` targets, `1.35x` display cap)**:
  1. Set narrow width via `adb shell wm size` (check `adb shell wm density` first; e.g. `adb shell wm size 640x1280` at 320 dpi) and inspect `Home`, `Budgets`, `Loans`, `Activity`, and `Family Hub`.
  2. Raise OS font scale (`adb shell settings put system font_scale 1.6`).
  3. **Expected**: `22pt` titles, `16pt` screen gutters, `44pt` minimum header height, zero horizontal overflow, no overlapping header buttons, and `>= 44pt` touch targets on all interactive controls. Reset afterward:
     ```powershell
     adb shell wm size reset
     adb shell settings put system font_scale 1.0
     ```
- **AC-5 (Safe areas & Android IME keyboard reachability on every overlay/route)**:
  1. Open and inspect each overlay in turn under Android status bar/notch + bottom gesture bar:
     - `QuickAddSheet` (tap **`+`**)
     - `DatePickerSheet` (tap date chip in Quick Add)
     - `TransactionDetailSheet` (tap any row)
     - `PeriodPickerSheet` (tap month pill on `Home` or `Budgets`)
     - `MemberFilterSheet` (tap **`Everyone`** on `Activity`)
     - `BudgetDetailSheet` → `BudgetFormSheet` → `CategoryFormModal` (on `Budgets`)
     - `LoanDetailSheet` → `LoanFormModal` (on `Loans`)
     - `Family Hub` → `HouseholdSettingsSheet` (avatar stack → **`Edit`**)
     - `Sign In`, `Onboarding`, and `Join` routes
  2. **Expected**: Zero content sits under the Android status bar/cutout or system navigation bar; close/action buttons remain fully visible.
  3. Focus text inputs in **`QuickAddSheet`** (`Merchant or source`, `Add note`), **`BudgetFormSheet`**, **`CategoryFormModal`**, **`LoanFormModal`**, **`Sign In`**, and **`Onboarding`** so the Android keyboard rises, then scroll.
  4. **Expected**: The primary Save/Submit CTA remains reachable (either pinned or scrollable into view) while the keyboard is open.

---

## Spec 0011 — Family Hub & Household Settings

**Status**: `Test it` ticked in `scope.md`; `Verify it` unchecked and `verify.md` items `[ ]`. **Waiting for native Android verification**.
**Mark done in**: [0011/verify.md](specs/0011-family-hub-household-settings/verify.md) · [0011/index.md](specs/0011-family-hub-household-settings/index.md) · [scope.md (#11)](scope/scope.md#L196-L207)

### Skill Commands

- **Next**: `/check verify family hub & household settings`
- **Done**: `/architect family hub & household settings`, `/develop family hub & household settings`, `/test family hub & household settings`

### EAS Android Build Click-for-Click Procedure

- **AC-1 & AC-2 (Per-member Earned/Spent & `Former member` reconciliation)**:
  1. On a household with 2 active members (`Admin` + `Member`) and transactions logged for each (plus optionally a soft-deleted/removed member's historical transactions in the current period):
  2. Tap the top-right **avatar stack** on `Home` to open **`Family Hub`**.
  3. **Expected**: Displays household name, **`This period`** badge + date range, each active member with `You` tag, `Admin`/`Member` badge, `Earned $...` (`income`), and `Spent $...` (`expense + loan_payment`), plus any removed member shown as **`Former member`**. Summing member rows equals household period totals (excluding soft-deleted transactions).
- **AC-3 (Admin-only `Copy code` & `Share invite`)**:
  1. Open `Family Hub` as a **regular `Member`** → **Expected**: **`Invite your family`** card (`Copy code` / `Share invite`) and **`Edit`** on `Household settings` are **hidden**.
  2. Open `Family Hub` as an **`Admin`** → tap **`Copy code`**.
  3. **Expected**: Toast confirms copy, and pasting into any text field pastes **only** the 6-character code.
  4. Tap **`Share invite`**, then press Android Back to **cancel** the share sheet.
  5. **Expected**: No error Toast appears and `Family Hub` stays open.
- **AC-4 & AC-5 (Household settings & Currency lock guard)**:
  1. In a **brand-new empty household** (zero transactions, budgets, loans, or receipts) while **online**: open `Family Hub` → tap **`Edit`** on `Household settings`.
  2. **Expected**: Fresh pull completes, **`Base currency`** chips are enabled, and **`Budget reset day`** `-`/`+` stepper works (`1..31`). Switch currency (e.g. `USD` → `EUR`) and tap **`Save Settings`** → updates across `Home` and `Family Hub`.
  3. Turn on **Airplane Mode** and tap **`Edit`** → **Expected**: Currency change is disabled offline while **`Budget reset day`** remains editable offline with a clear warning that periods/summaries will recalculate. Change reset day and tap **`Save Settings`** → updates `This period` range and `Sync Status` shows `Pending uploads: 1`.
  4. Reconnect, add at least 1 transaction (or budget/loan/receipt), then open `Family Hub` → tap **`Edit`**.
  5. **Expected**: **`Base currency`** picker is locked/disabled because financial history exists, while **`Budget reset day`** remains editable.
- **AC-6, AC-7, AC-8 (`My alert preferences`, offline save, `Retry Sync`)**:
  1. Under **`My alert preferences`**, toggle **`80% budget alert`** and **`Bill due alert`** while **offline**.
  2. **Expected**: Switches update immediately and queue to outbox (`Pending uploads` increases); close and reopen `Family Hub` → values persist.
  3. Restore connectivity and tap **`Retry Sync`** if `Sync Status` shows pending/error → **Expected**: Flushes cleanly and `Pending uploads` returns to `0`.
  4. _(Multi-admin LWW check)_: Have 2 admins edit `Budget reset day` on two devices and sync → higher `updatedAtMs` wins and updates `Family Hub` live.
- **AC-9 & AC-10 (`Sign Out`, error states, `320dp` & `200%` text accessibility)**:
  1. Test `Family Hub` at `320dp` width and `200%` font scale (`adb shell settings put system font_scale 2.0`, reset to `1.0` afterward).
  2. **Expected**: Zero clipped controls, tabular money columns stay aligned, all buttons/switches have `>= 44pt` touch targets, and **`Sign Out`** signs out cleanly.

---

## Spec 0012 — Receipt OCR & Parser Proxy

**Status**: All 5 automated command checks (`typecheck`, `lint`, `functions build`, Jest mobile + functions, Firestore rules `parseRateLimits`) are `[x]` in `verify.md`. **All 8 native UI/manual items remain `[ ]`** waiting for EAS Android build verification on a real device.
**Mark done in**: [0012/verify.md](specs/0012-receipt-ocr-parser-proxy/verify.md) · [0012/index.md](specs/0012-receipt-ocr-parser-proxy/index.md) · [scope.md (#10)](scope/scope.md#L178-L192)

### Skill Commands

- **Next (`GA` tier)**:
  1. `/check verify receipt ocr & parser proxy`
  2. `/check review receipt ocr & parser proxy`
  3. `/document pr` (or `/document changelog` / `/document release-note`)
  4. `/sync`
- **Done**: `/architect receipt ocr & parser proxy`, `/develop receipt ocr & parser proxy`, `/test receipt ocr & parser proxy`

### EAS Android Build Click-for-Click Procedure

- **AC-1 & AC-9 (Conditional `Scan receipt` trigger, `Attach`/`Replace receipt`, denied permissions, dark viewfinder)**:
  1. Tap **`+`** to open `QuickAddSheet`. Check **`Expense`**, **`Income`**, and **`Loan Payment`** segments.
  2. **Expected**: Dashed **`Scan receipt`** trigger (`brandTint` + `brandDashedBorder`) appears **only** in **`Expense`** mode and is hidden in `Income` and `Loan Payment`.
  3. Deny Camera permission when prompted (or revoke Camera & Photos in Android App Info → Permissions), then tap **`Scan receipt`**.
  4. **Expected**: `ReceiptScannerModal` renders the OS Settings recovery card with **`Open Settings`** button (and library import button remains accessible). Tap **`Open Settings`** and grant Camera & Photos permissions.
  5. Reopen **`Scan receipt`** → **Expected**: Dark viewfinder (`#0B0B10` backdrop) renders live camera feed with capture button and photo library button.
  6. Open an existing `expense` in `TransactionDetailSheet` → **Expected**: Shows **`Attach receipt`** (or **`Replace receipt`** if one exists).
- **AC-2 (Draft JPEG lifecycle & private local storage)**:
  1. In `QuickAddSheet` (`Expense`), tap **`Scan receipt`**, capture a receipt photo (or pick from library), then tap **`Close receipt scanner`** or **`Retake`** (or switch segment to **`Income`**).
  2. **Expected**: Draft JPEG is discarded cleanly without leaking orphan files or saving a receipt.
- **AC-3 (On-device ML Kit OCR, PII redaction, empty/zero warnings)**:
  1. Point the camera at a **blank wall/table** and tap capture.
  2. **Expected**: Inline warning appears offering **`Retake`** and **`Continue manually`**. Tap **`Retake`**.
  3. Capture or import a receipt photo that has text without a positive total (or blurry total).
  4. **Expected**: Non-blocking warning offers **`Retake`** or **`Continue manually`** while keeping the local photo attached.
  5. Capture a clear receipt containing a phone number, email, or masked card (`**** 1234`) plus a 12–13 digit product barcode (and inspect Metro/`functions` logs if verifying payload).
  6. **Expected**: Phone/email/card PII is replaced locally with `[PHONE]`/`[EMAIL]`/`[CARD]` while 12–13 digit barcodes stay intact; zero raw OCR text is saved to SQLite or sent unredacted.
- **AC-4 & AC-5 (Online Gemini proxy vs offline regex fallback)**:
  1. **Online with `EXPO_PUBLIC_RECEIPT_PARSER_URL` configured** (or Functions Emulator): scan a clear grocery receipt.
     - **Expected**: Calls `POST /parseReceipt`, returns parsed merchant, date, category match, total, tax, and line items; no offline fallback banner shown.
  2. **Offline (Airplane Mode)** or with `EXPO_PUBLIC_RECEIPT_PARSER_URL` unset: scan a clear receipt with `$24.50` / `Total 24.50`.
     - **Expected**: Falls back immediately to local regex parser (`parseReceiptFallback`), fills detected fields, and shows the non-blocking inline offline/limited-detail banner.
- **AC-6 (Foreign currency mismatch guard)**:
  1. In a **`USD`** household, scan (or import an image of) a **`EUR`** receipt (e.g. `EUR 18.50` / `€18.50`).
  2. **Expected**: `QuickAddSheet` displays a currency mismatch warning, leaves `USD` amount unconfirmed (`Save` disabled), and enables Save only after you edit the `USD` amount `> 0` or tap **`Confirm USD amount`**. On save, `receipts` retains `EUR` `18.50` while `transactions` stores the `USD` amount.
- **AC-7 (Editing/deleting line items & `Attach`/`Replace` on existing expense)**:
  1. After scanning in `QuickAddSheet`, tap the receipt pill (`Toggle scanned receipt line items`), edit an item description or remove a line item.
  2. **Expected**: Line item updates without altering `QuickAddSheet`'s transaction total (`amountCents`) or `receipts.totalCents`. Tap **`Save Expense`**.
  3. Open that expense in `TransactionDetailSheet` → tap **`Replace receipt`** → scan another receipt → tap **`Attach Receipt`** in the inline review step.
  4. **Expected**: Replaces the receipt atomically and updates the detail sheet.
- **AC-8 (`ReceiptViewerSheet` on scanning device vs second family device)**:
  1. On the **scanning Android phone**: open the expense in `TransactionDetailSheet` → tap **`View receipt`**.
  2. **Expected**: `ReceiptViewerSheet` renders the `#FBFBF8` receipt paper card (merchant, date, total, tax, monospace `tabular-nums` line items) PLUS the local photo thumbnail; tap the thumbnail (`Open full screen receipt photo`) → opens full-screen photo preview, then tap close.
  3. On a **second family phone** signed into the same household: open the same synced expense in `TransactionDetailSheet` → tap **`View receipt`**.
  4. **Expected**: Renders the synced merchant, date, total, tax, and line items on the receipt paper card, PLUS the privacy note **`"Photo stored on scanning device only"`** (no photo uploaded).

---

## Spec 0014 — Native Dependency Freeze & OTA Updates

**Status**: `Test it` ticked in `scope.md`; `Verify it` unchecked and `verify.md` items `[ ]`. **Waiting for EAS Android build + OTA + release Crashlytics verification**.
**Mark done in**: [0014/verify.md](specs/0014-ota-updates-native-dependency-lock/verify.md) · [0014/index.md](specs/0014-ota-updates-native-dependency-lock/index.md) · [scope.md (#14)](scope/scope.md#L71-L81)

### Skill Commands

- **Next**: `/check verify native dependency freeze & OTA updates`
- **Done**: `/architect native dependency freeze & OTA updates`, `/develop native dependency freeze & OTA updates`, `/test native dependency freeze & OTA updates`

### EAS Android Build Click-for-Click Procedure

- **AC-1 & AC-2 (Native dependency manifest & minimal Android permissions)**:
  1. Inspect resolved public config (verifies `microphonePermission: false`, `enableRemoteNotifications: false`, `updates`, and `runtimeVersion` per AC-2/AC-3):
     ```powershell
     npx expo config --type public --json
     ```
  2. On your installed EAS Android build, open Android **Settings > Apps > Hearth > Permissions**.
  3. **Expected**: Camera, Photos/Media, and Notifications permissions are supported; **Microphone (`RECORD_AUDIO`) is never requested**.
- **AC-3 (`expo-updates` offline launch & `eas.json` channels)**:
  1. Turn on **Airplane Mode** on Android and cold-launch the **`preview`** build.
  2. **Expected**: App boots immediately (`fallbackToCacheTimeout: 0`) without stalling on network update checks.
- **AC-4 (Sanitized Crashlytics reporting in release build `__DEV__ === false`)**:
  1. In an EAS **`preview`** Android build (`__DEV__ === false`), exercise an error path that triggers `log.error(...)`.
  2. Check **Firebase Console > Crashlytics** after reopening the app online.
  3. **Expected**: Non-fatal error log appears capped at `<= 1024` chars with `email`, `merchant`, `*Cents`, `oobCode`, `uid`, `displayName`, `title`, phone, and card values scrubbed (`[REDACTED]`), while raw unredacted JS crash auto-capture remains disabled (`firebase.json`).
- **AC-5 (`FamilyHub` version & update channel footer)**:
  1. In the fresh embedded EAS Android build, open **`Family Hub`** (`avatar stack`) and scroll to the bottom.
  2. **Expected**: Footer (`family-hub-version-footer`) shows **`Version 1.0.0 · embedded`** (with **`preview`** or **`development`** badge if `Updates.channel` is populated by the EAS build, and no channel badge if `channel` is `null`).
  3. To test live OTA delivery on a `preview` build, publish a JS-only OTA update:
     ```powershell
     eas update --channel preview --message "Verify OTA footer"
     ```
  4. Force-close and reopen the **`preview`** Android app **twice** while online (first launch downloads in background via `ON_LOAD`, second launch applies), then open **`Family Hub`** and scroll to the bottom.
  5. **Expected**: Footer now shows **`Version 1.0.0 · <8-char-update-id>`** alongside the neutral **`preview`** badge.

---

## Spec 0013 — Receipt Details Sync & Local Bill Reminders

**Status**: **Proposed (`planned · needs a decision` in `docs/scope/scope.md`) — not yet implemented.**
**Mark done in**: [0013 spec](specs/0013-receipt-details-sync-bill-reminders.md) · [scope.md (#12)](scope/scope.md#L211-L214) (`verify.md` will be generated after `/develop` + `/check verify`)

### Skill Commands

- **Next (in order)**:
  1. `/architect receipt cloud storage & bill reminders` (ratify `0013-receipt-details-sync-bill-reminders.md` / tick `Design it (spec)` in `scope.md`)
  2. `/develop receipt details sync and local bill reminders`
  3. `/check verify receipt details sync and local bill reminders`
  4. `/test receipt details sync and local bill reminders`
  5. `/sync`

### Planned EAS Android Click-for-Click Procedure (Run After `/develop` Ships Spec 0013 via `eas update`)

1. **AC-1 (`storagePath == null` & no Storage emulator)**: Confirm `firebase.json` has no `emulators.storage` block and Firestore rules reject any receipt with non-null `storagePath`.
2. **AC-2 (12th table & wipe cancellation)**: Sign out in `Family Hub` after scheduling reminders → confirm OS scheduled notifications cancel so another user never receives old reminders.
3. **AC-3 (Android channels, Home prompt card, `Open Settings` fallback)**:
   - On `Home` (`offset = 0`), tap **`Not now`** or **`Enable reminders`** on `"Turn on local reminders"` card.
   - Deny notification permission → open **`Family Hub`** → verify inline denied card with **`Open Settings`** opens Android Notification Settings, then enable notifications and return to Hearth (`AppState` `'active'` refreshes status).
4. **AC-4 (Loan reminders at `9:00 AM` local time)**: Enable **`Bill due alert`**, add an unpaid loan due >= 4 days out → verify `before_3d` and `due_day` schedules exist; log a payment or rename/delete the loan → verify obsolete schedules cancel/update.
5. **AC-5 & AC-6 (Budget `80%` / `100%` alerts & privacy copy)**: Enable **`80% budget alert`**, push a budgeted category past `80%` then `100%` → verify lock-screen notifications show **`"Budget warning"`** / **`"Budget alert"`** with **zero** dollar amounts, and jumping straight `<80%` → `>=100%` fires only `over_100`.
6. **AC-7 & AC-8 (Deep-link notification taps)**: Tap a **`loan_due`** notification → opens `Loans` and `QuickAddSheet` in `Loan Payment` mode (or `"This loan is already paid off"` toast if paid); tap a **`budget_threshold`** notification → opens `Budgets`.
