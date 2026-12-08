# 0004. Authentication and household onboarding

**Date**: 2026-12-07
**Status**: In Progress

## Summary

Hearth lets family members sign in without passwords using either Google Sign In or an Email Magic Link (a one tap sign in link sent to your inbox). Once signed in, new users can create a household, join an existing one with a six character invite code or tapped invite link, rotate invite codes, or remove members using client side Firestore transactions so the entire app runs on the free Firebase Spark plan with zero Cloud Functions. All household data stays isolated to one family per account, and switching accounts wipes local device storage before loading the next user.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Requirements

**User stories**:
- As a family member, I want to sign in without remembering a password using Google or an email link so getting started on my phone feels effortless.
- As the first adult in a family, I want to create a household with sensible defaults and immediately share a six character invite code or link with my partner.
- As an invited family member, I want to tap an invite link or type a six character code to join my family, stay signed in across app restarts (even offline), and never risk seeing another account's records on a shared device.

**Acceptance criteria**:
- **AC-1**: Users can sign in passwordlessly using Google Sign In (`@react-native-google-signin/google-signin`, checking `hasPlayServices` on Android and verifying a non null `idToken`) on iOS and Android or Firebase Email Magic Link (`sendSignInLinkToEmail` + `signInWithEmailLink`), with Apple Sign In UI explicitly deferred from Slice 1 while preserving Firebase Auth's one account per email linking behavior; all provider and Firestore transaction errors map to a typed `Result<T, AuthError>` contract with a benign `cancelled` code.
- **AC-2**: Requesting an Email Magic Link normalizes the address (`trim().toLowerCase()`), persists `pendingMagicLinkEmail` and `pendingMagicLinkSentAtMs` in SQLite (`auth_session_state`), enforces a `60000ms` (60 second) resend cooldown, and shows a waiting confirmation view (including a Use a different email action); opening the returned link on `src/app/auth/link.tsx` captures the full URL via `Linking.useURL()` / `Linking.getInitialURL()`, completes sign in automatically if the saved email exists, prompts directly on `/auth/link` for the email if missing (cross device open), and clears `pendingMagicLinkEmail` and `pendingMagicLinkSentAtMs` on any successful sign in.
- **AC-3**: A Firebase Hosting site (`hosting/public/`) configured in `firebase.json` (`rewrites` for `/join/**` and `/auth/link/**`, `Content-Type: application/json` header on `/.well-known/apple-app-site-association`, plus optional `emulators.hosting` on port `5000`) preserves query parameters (`window.location.search`) and renders both an automatic redirect and a manual Open Hearth link to `hearth://auth/link` and `hearth://join/<code>`, paired with build time `associatedDomains` and Android `autoVerify: true` `intentFilters` in `app.config.ts`.
- **AC-4**: On cold launch, `_layout.tsx` triggers `useAuthStore.initialize()` (`initializeDatabase()` -> `ensureAuthReady()` -> `auth.authStateReady()`), trusting the persisted Firebase Auth session plus local SQLite `households`, `members`, `sync_state`, and `auth_session_state` (`lastSignedInUid === uid && bootstrapComplete === true`) so an already onboarded user enters `ready` immediately offline, immediately calling `syncEngine.recoverStaleInFlight()`, `syncEngine.startListeners(householdId, uid)`, and non blocking `syncEngine.pullAndFlush(householdId, uid)` (or showing a retryable `db_error` view if SQLite initialization fails).
- **AC-5**: When a Firebase user has no complete local household yet, the client queries `users/{uid}` in Firestore: if missing, the user routes to `/(onboarding)` to either Create Household (blank `name`, curated base currency `['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'ZAR', 'MAD', 'JPY', 'INR']` defaulting to `'USD'`, integer reset day `1..31` defaulting to `1`, editable `displayName` prefilled from Google profile or email prefix truncated to 60 chars, and editable `avatarColor` swatch defaulting to `#3B28CC`) or Join Household (6 character uppercase code from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, `displayName`, and `avatarColor`); if `users/{uid}` already exists, the client enters `bootstrapping` and runs `syncEngine.bootstrap(householdId, uid)` followed by `syncEngine.startListeners(householdId, uid)` without reentering Create or Join. Period calculations clamp each monthly boundary to that month's last calendar day as defined in Spec `0005`.
- **AC-6**: Submitting Create, Join, Rotate Invite Code, or Remove Member runs an atomic client side Firestore `runTransaction` via `@react-native-firebase/firestore` (`persistence: false`) with zero Cloud Functions calls: `createHousehold` atomically creates `households/{householdId}`, the `admin` member `households/{householdId}/members/{memberId}`, the 11 default `categories` (`isDefault: true`), `users/{uid}`, and `invites/{inviteCode}`; `joinHouseholdByCode` verifies `invites/{inviteCode}`, creates the `member` doc (`role: 'member'`), creates `users/{uid}`, and updates `invites/{inviteCode}.updatedAtMs` to prove possession of the active code; `rotateInviteCode` (admin only) atomically deletes `invites/{oldCode}`, creates `invites/{newCode}`, and updates `households/{householdId}.inviteCode`; `removeMember` (admin, or self when another active `admin` remains verified inside the transaction) soft deletes `members/{memberId}` (`deletedAtMs`) and atomically deletes `users/{targetUid}`. After `createHousehold` succeeds, an Invite Family confirmation step displays the new 6 character code and native `Share.share` sheet (sharing the `https://<linkDomain>/join/<code>` link and code) before entering `bootstrapping`.
- **AC-7**: `src/app/join/[code].tsx` (exempt from `_layout.tsx` auto redirects and gated on `status !== 'initializing'`) normalizes and validates `[code]` against `^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$` (showing an invalid code fallback with manual entry): if signed out, `auth_session_state.pendingInviteCode` persists across sign in (even across a UID mismatch wipe) and prefills Join; if signed in without a household, it routes to Join prefilled; if the user already belongs to an active household, `src/app/join/[code].tsx` displays an explanatory prompt stating one household per account with Sign Out and Go Home actions.
- **AC-8**: If `users/{uid}` lookup fails offline/transiently during startup or sign in, or if `syncEngine.bootstrap()` fails after `createHousehold` or `joinHouseholdByCode` commits to Firestore, the app enters `bootstrap_error` and displays a dedicated recovery screen with Retry Sync and Sign Out buttons rather than falsely routing to Create or Join (which would fail with `already_exists` in `firestore.rules`).
- **AC-9**: `joinHouseholdByCode` enforces per UID failed join attempt throttling via `joinRateLimits/{uid}` in Firestore (`firestore.rules` restricts access to the owning UID, enforces monotonic increments within a fixed `900000ms` window, blocks `invites/{inviteCode}` `get` reads once `blockedUntilMs > request.time.toMillis()`, denies `invites` `list` queries, and allows deleting `joinRateLimits/{uid}` only atomically inside a successful join transaction): on `not_found`, the client updates `joinRateLimits/{uid}` in its own `runTransaction(...)`; the 5th failed lookup sets `blockedUntilMs = nowMs + 900000` while returning `not_found`, subsequent attempts before `blockedUntilMs` fail immediately with `rate_limited`, and a successful join atomically deletes `joinRateLimits/{uid}` inside the join transaction.
- **AC-10**: Signing out (including `GoogleSignin.signOut()`), detecting a Firebase UID mismatch against `auth_session_state.lastSignedInUid` or local `members`, losing Firebase Auth unexpectedly (`onAuthStateChanged(null)`), or receiving mid session `users/{uid}` eviction via `syncEngine`'s explicit `onMembershipRevoked` callback runs fenced `wipeLocalData()` (truncating all 10 SQLite tables including `auth_session_state`), resets auth and sync stores, and routes cleanly to `/(auth)/sign-in` or `/(onboarding)`.

## Decision

**Chosen option**: Option 1: Client side Firestore transactions with atomic `firestore.rules` (Spark plan)

We will build passwordless authentication using `@react-native-firebase/auth` (Email Magic Link) and `@react-native-google-signin/google-signin` (Google Sign In), route deep links and auth gating through Expo Router backed by a local SQLite `auth_session_state` singleton table, and execute `createHousehold`, `joinHouseholdByCode`, `rotateInviteCode`, and `removeMember` directly via `@react-native-firebase/firestore` `runTransaction` calls guarded by `getAfter()` and `existsAfter()` invariants in `firestore.rules` so Hearth runs on the free Firebase Spark plan without Cloud Functions.

**Implementation skills**: `expo-router` (`expo/skills`, `.agents/skills/expo-router/`) · `expo-design-system` (`expo/skills`, `.agents/skills/expo-design-system/`) · `styling-nativewind-v4-expo` (`tristanmanchester/agent-skills`, `.agents/skills/styling-nativewind-v4-expo/`) · `firebase-auth-basics` (`firebase/plugin`, `C:\Users\DoddleLearnZW\.gemini\config\plugins\firebase\skills\firebase_auth_basics\`) · `firebase-hosting-basics` (`firebase/plugin`, `C:\Users\DoddleLearnZW\.gemini\config\plugins\firebase\skills\firebase_hosting_basics\`) · `firebase-firestore` (`firebase/plugin`, `C:\Users\DoddleLearnZW\.gemini\config\plugins\firebase\skills\firebase_firestore\`)

## Feature design

**Data model sketch**:

*Net new local only SQLite table (`src/db/schema.ts`, added to `truncateAllTables()`)*:

| Table | PK | Fields & constraints |
|---|---|---|
| `auth_session_state` | `id` (`integer`, singleton `1`) | `lastSignedInUid` (`text` null), `pendingMagicLinkEmail` (`text` null), `pendingMagicLinkSentAtMs` (`integer` null), `pendingInviteCode` (`text` null), `pendingInviteReceivedAtMs` (`integer` null, informational, no TTL), `updatedAtMs` (`integer` req). Upserted by `id = 1` because `truncateAllTables()` removes row `1`. |

*Firestore membership & rate limit collections (`firestore.rules` enforced, client `runTransaction` written)*:

| Collection | Doc ID | Fields & rules |
|---|---|---|
| `users/{uid}` | Firebase Auth `uid` | `householdId` (`string` 1..128), `memberId` (`string` 1..128), `updatedAtMs` (`int >= 0`), optional `serverUpdatedAt`, `lastOutboxId`. Owner only `get` (`list` and `update` denied). `create` requires owner, `!exists(users/{uid})`, and `getAfter` active member doc for `uid`. `delete` requires owner or household `admin` and `getAfter` soft deleted `members/{memberId}`. |
| `invites/{inviteCode}` | 6 char uppercase code | `householdId` (`string` 1..128), `createdByUserId` (`string == auth.uid`), `updatedAtMs` (`int >= 0`), optional `serverUpdatedAt`, `lastOutboxId`. `get` allowed for authenticated, non rate limited users (`list` denied). `create` requires `getAfter` household `inviteCode == inviteCode` and admin role. `update` allowed during join (`updatedAtMs > resource.data.updatedAtMs`, active household `inviteCode == inviteCode`). `delete` requires admin and `getAfter` household `inviteCode != inviteCode`. |
| `joinRateLimits/{uid}` | Firebase Auth `uid` | `failedAttempts` (`number` int, `>= 1`), `windowStartedAtMs` (`number` int), `blockedUntilMs` (`number` int null), `updatedAtMs` (`number` int). Owner only `get`, `create`, `update` (monotonic increments inside `900000ms` window; blocked updates denied until `blockedUntilMs` expires), and `delete` (only when `existsAfter(users/{uid})` proves a successful join). |

*Token extension (`src/theme/tokens.json` & `src/theme/tokens.ts`)*:
- Add missing swatch tokens to `colors` / `avatarPalette` so all 8 onboarding swatches (`#3B28CC`, `#10B981`, `#F26D5B`, `#F5A623`, `#3B82F6`, `#EC4899`, `#6366F1`, `#8B5CF6`) come strictly from `tokens.json` without inline hex literals.

*Existing entities reused unchanged (from Spec `0003`)*: `households`, `members`, `categories`.

**State transitions**:

App auth and onboarding state machine (`useAuthStore.status`):
- `initializing` -> `db_error` (`initializeDatabase()` fails; shows Retry / Wipe Local Storage action)
- `initializing` -> `signed_out` (no Firebase `currentUser`)
- `initializing` -> `ready` (cached Firebase `currentUser` matches `auth_session_state.lastSignedInUid` and active local `members` plus `households` rows exist with `sync_state.bootstrapComplete === true`; immediately invokes `syncEngine.recoverStaleInFlight()`, `syncEngine.startListeners(householdId, uid)`, and non blocking `syncEngine.pullAndFlush(householdId, uid)`)
- `initializing` -> `needs_onboarding` (Firebase `currentUser` exists, UID check passed or wiped, and Firestore `users/{uid}` returns `null`)
- `initializing` -> `bootstrapping` (Firebase `currentUser` exists, local household absent or incomplete, and Firestore `users/{uid}` exists)
- `initializing` | `signed_out` -> `bootstrap_error` (Firestore `getUserLookup(uid)` fails offline or transiently)
- `signed_out` -> `needs_onboarding` | `bootstrapping` | `bootstrap_error` (on Google Sign In or Email Magic Link completion; clears `pendingMagicLinkEmail` and `pendingMagicLinkSentAtMs`, runs `wipeLocalData()` first if `lastSignedInUid` belonged to a different UID while preserving any signed out `pendingInviteCode`, then writes `lastSignedInUid = uid`)
- `needs_onboarding` -> `invite_created` (after `createHousehold` transaction succeeds; clears `pendingInviteCode`, displays 6 char code and share CTA)
- `invite_created` -> `bootstrapping` (user taps Continue)
- `needs_onboarding` -> `bootstrapping` (after `joinHouseholdByCode` transaction succeeds; clears `pendingInviteCode`)
- `bootstrapping` -> `ready` (when `syncEngine.bootstrap(householdId, uid)` succeeds; starts `syncEngine.startListeners(householdId, uid)`)
- `bootstrapping` -> `bootstrap_error` (when `syncEngine.bootstrap(...)` or `getUserLookup(uid)` fails; Retry Sync transitions back to `bootstrapping`)
- `ready` | `bootstrapping` | `bootstrap_error` | `needs_onboarding` | `invite_created` -> `signed_out` (user signs out or unexpected `onAuthStateChanged(null)` fires; runs `GoogleSignin.signOut()` and fenced `wipeLocalData()`)
- `ready` -> `needs_onboarding` (`syncEngine` fires `onMembershipRevoked` after `users/{uid}` deletion or `PERMISSION_DENIED` pull eviction; re stamps `lastSignedInUid = uid` after wipe)

**API surface**:

| Surface | Method / Signature | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `createHousehold` | Client `runTransaction` (`src/features/auth/household-tx.ts`) | `name`, `baseCurrency`, `budgetResetDay` (`1..31`), `displayName`, `avatarColor` | `Result<{ householdId, memberId, inviteCode }, AuthError>` | Firebase Auth `currentUser.uid` | `unauthenticated`, `already_exists`, `invalid_argument`, `network_error` |
| `joinHouseholdByCode` | Client `runTransaction` (`src/features/auth/household-tx.ts`) | `inviteCode` (6 chars), `displayName`, `avatarColor` | `Result<{ householdId, memberId }, AuthError>` | Firebase Auth `currentUser.uid` | `unauthenticated`, `already_exists`, `not_found`, `rate_limited`, `invalid_argument`, `network_error` |
| `rotateInviteCode` | Client `runTransaction` (`src/features/auth/household-tx.ts`) | `householdId` | `Result<{ inviteCode, inviteCodeUpdatedAtMs }, AuthError>` | Auth + household `admin` | `unauthenticated`, `permission_denied`, `not_found`, `network_error` |
| `removeMember` | Client `runTransaction` (`src/features/auth/household-tx.ts`) | `householdId`, `memberId` | `Result<{ removedMemberId }, AuthError>` | Auth + household `admin` (or self if another active admin remains) | `unauthenticated`, `permission_denied`, `failed_precondition`, `not_found`, `network_error` |
| Firebase Auth Google | `hasPlayServices()` + `GoogleSignin.signIn()` + `signInWithCredential()` | Google ID token | `Result<FirebaseUser, AuthError>` | Public provider flow | `cancelled`, `play_services_unavailable`, `config_error`, `network_error` |
| Firebase Auth Magic Link | `sendSignInLinkToEmail()` + `signInWithEmailLink()` | `email`, `ActionCodeSettings`, full incoming URL | `Result<FirebaseUser, AuthError>` | Public email flow | `invalid_email`, `expired_link`, `invalid_link`, `missing_email`, `rate_limited` |
| `syncEngine.onMembershipRevoked` | Callback registration on `SyncEngine` | Listener `(householdId) => void` | Triggers auth store transition to `needs_onboarding` | Internal sync | Never throws back into `runPullInternal` |
| Expo Router routes | `/(auth)/sign-in`, `/(onboarding)/index`, `/join/[code]`, `/auth/link`, `/` | Deep link param `code` or URL query params | Route render / redirect | Guarded in `_layout.tsx` | Exempts `/join/[code]`, `/auth/link`, and `__DEV__` `/design-system` |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| `createHousehold` / `rotateInviteCode` | `inviteCode` (6 chars) | Client CSPRNG (`crypto.getRandomValues` fallback via `src/lib/uuid.ts` entropy or `Math.random` only if CSPRNG absent) over `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, checked for non existence via `tx.get(invites/{candidate})` up to 8 attempts |
| `createHousehold` / `joinHouseholdByCode` | `householdId`, `memberId`, `categoryId` | Client UUIDv4 (`generateUuidV4()` in `src/lib/uuid.ts`) |
| `createHousehold` | Default 11 `categories` rows | Shared `DEFAULT_CATEGORIES` constant (`src/features/categories/defaults.ts`) |
| `createHousehold` / `joinHouseholdByCode` / `rotateInviteCode` / `removeMember` | `serverUpdatedAt` and `lastOutboxId` | `serverTimestamp()` (`@react-native-firebase/firestore`) and `null` |
| Google Sign In config | `webClientId` passed to `GoogleSignin.configure()` | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` |
| Email Magic Link `ActionCodeSettings` | `{ url: "${linkOrigin}/auth/link", handleCodeInApp: true, iOS: { bundleId: "com.hearth.family" }, android: { packageName: "com.hearth.family", installApp: false } }` | `linkOrigin` from `EXPO_PUBLIC_FIREBASE_AUTH_LINK_DOMAIN` else `https://${projectId}.firebaseapp.com` |
| Email Magic Link incoming URL & email | Full link URL and `email` passed to `signInWithEmailLink(email, url)` | URL from `Linking.useURL()` / `Linking.getInitialURL()`; `email` from `auth_session_state.pendingMagicLinkEmail` or inline prompt on `/auth/link` |
| Build time Universal & App Link host | `applinks:${linkHost}` and Android `intentFilters` host | `app.config.ts` reads `EXPO_PUBLIC_FIREBASE_AUTH_LINK_DOMAIN`, else `.firebaserc` / `google-services.json` `project_id` + `.firebaseapp.com` (omits HTTPS filters if absent) |
| Onboarding form defaults | `householdName` (`''`), `baseCurrency` (`'USD'`), `budgetResetDay` (`1`, selectable through `31`), `displayName`, `avatarColor` (`'#3B28CC'`) | Curated currencies `['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'ZAR', 'MAD', 'JPY', 'INR']`; `displayName` from `user.displayName` or `email.split('@')[0]` (fallback `''`, max 60 chars); `avatarColor` from `tokens.json` `avatarPalette` |
| Post create Invite Family step | 6 character `inviteCode` and share URL `https://${linkHost}/join/${inviteCode}` | Returned by `createHousehold` output (`inviteCode`) combined with `linkOrigin` |
| Deep link invite prefill | Uppercase 6 character code | Route param `code` from `/join/[code]` (`trim().toUpperCase()`), validated against `^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$`, stored in `auth_session_state.pendingInviteCode` |
| Offline cold start & `src/app/index.tsx` | `household` (`name`, `baseCurrency`, `inviteCode`), `member` (`displayName`, `role`, `avatarColor`), `syncStatus` | Local SQLite `getHousehold()` and `getActiveMemberByUserId(uid)` plus `useSyncStore.syncStatus` |

**Key invariants**:
- Local SQLite data belongs strictly to one Firebase `uid` (`auth_session_state.lastSignedInUid`). Any sign in or startup detection of a different UID runs fenced `wipeLocalData()` before reading or writing domain tables, preserving any signed out session `pendingInviteCode` captured right before sign in.
- Every membership mutation (`createHousehold`, `joinHouseholdByCode`, `rotateInviteCode`, `removeMember`) executes inside a single Firestore `runTransaction` so `users/{uid}`, `invites/{code}`, `households/{householdId}`, and `members/{memberId}` never drift out of sync.
- Failed join attempts in `joinHouseholdByCode` persist even though invalid invite lookups return `not_found`. Rate limit counter updates in `joinRateLimits/{uid}` run inside their own `runTransaction(...)` outside the join transaction; successful joins delete `joinRateLimits/{uid}` atomically inside the join transaction.
- Self removal in `removeMember` queries active admins (`deletedAtMs == null && role == 'admin'`) first and re verifies at least one other active admin inside `runTransaction` via `tx.get(otherAdminRef)` before soft deleting the caller's member doc and `users/{uid}`.
- Every Auth and Firestore transaction failure returns `Result<T, AuthError>` (`AuthErrorCode` union: `'cancelled' | 'invalid_email' | 'expired_link' | 'invalid_link' | 'missing_email' | 'play_services_unavailable' | 'network_error' | 'rate_limited' | 'already_exists' | 'not_found' | 'invalid_argument' | 'unauthenticated' | 'permission_denied' | 'failed_precondition' | 'config_error' | 'unknown'`).
- Eviction notifications fire via `syncEngine`'s explicit `onMembershipRevoked` callback (never from `truncateAllTables()`), preventing deadlocks inside `runPullInternal` and distinguishing sign out wipes from server membership revocation.

**Security model**:
- **Scope**: Personal PII (email address, display name, Firebase Auth tokens) and household tenancy isolation (`users/{uid}`, `households/{householdId}`).
- **Firebase Auth**: Passwordless only (Google Sign In + Email Magic Link) with one account per email linking enabled; native token persistence managed by `@react-native-firebase/auth` (iOS Keychain / Android SharedPreferences).
- **Firestore Security Rules (`firestore.rules`)**:
  - `users/{uid}`: Owner only `get` (`list` and `update` denied). `create` requires owner, `!exists(users/{uid})`, and `getAfter` active member doc for `uid`. `delete` requires owner or household `admin` and `getAfter` soft deleted `members/{memberId}`.
  - `invites/{inviteCode}`: `list` denied. `get` requires authenticated user with valid 6 char code and no active `joinRateLimits/{uid}` block. `create` requires `getAfter` household `inviteCode == inviteCode` and admin role. `update` requires valid active household `inviteCode == inviteCode` and strictly increasing `updatedAtMs` (proving possession of the active code during join without exposing `households/{householdId}` reads to non members). `delete` requires admin and `getAfter` household `inviteCode != inviteCode`.
  - `joinRateLimits/{uid}`: Owner only `get`, `create`, `update` (monotonic increments per `900000ms` window, updates blocked while `blockedUntilMs > request.time.toMillis()`), and `delete` (only when `existsAfter(users/{uid})` confirms a join).
  - `households/{householdId}` and `members/{memberId}`: Creation requires `!exists(users/{uid})` and matching `getAfter` cross links; invite rotation requires deleting old `invites/{oldCode}` and creating `invites/{newCode}` atomically; member soft delete requires deleting `users/{targetUid}` atomically.
- **Account isolation**: `wipeLocalData()` runs behind the `syncEngine` wipe fence on sign out, UID mismatch, unexpected `onAuthStateChanged(null)`, or `users/{uid}` deletion, truncating all 10 SQLite tables including `auth_session_state`.

**Configuration required**:
- `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`: Web OAuth 2.0 client ID from Firebase Console passed to `GoogleSignin.configure()`.
- `EXPO_PUBLIC_FIREBASE_AUTH_LINK_DOMAIN` (optional): HTTPS origin for Email Magic Link and web invite links (defaults to `https://<projectId>.firebaseapp.com`).
- `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST` (optional): Override host IP for physical device testing against local emulators (defaults to `10.0.2.2` on Android, `127.0.0.1` on iOS).
- `EXPO_PUBLIC_USE_FIREBASE_EMULATOR` (existing in `.env.example`): Connects `@react-native-firebase/auth` (`9099`) and `@react-native-firebase/firestore` (`8080`).
- `firebase.json` `hosting` block (`public: "hosting/public"`, `rewrites` for `/join/**` and `/auth/link/**`, JSON header for `/.well-known/apple-app-site-association`, `emulators.hosting` port `5000`) + `hosting/public/` static redirect HTML and `.well-known/` files.
- `app.config.ts` `ios.associatedDomains` and `android.intentFilters` (`autoVerify: true` for `/auth/link` and `/join`).

**Critical test scenarios**:
- Happy path (Google / Magic Link + Create): New user signs in, creates a household via client `runTransaction` with `MAD` currency and reset day `5` (seeding all 11 default categories), views the Invite Family code and shares `https://<domain>/join/<code>`, taps Continue, completes `syncEngine.bootstrap()`, starts listeners, and lands on `ready` with local SQLite populated; verifies **AC-1**, **AC-2**, **AC-5**, **AC-6**.
- Household creation with a late reset day: A signed in user selects reset day `31`, creates a household successfully, and receives the Invite Family confirmation; the client transaction and `firestore.rules` accept the value and the stored household is ready for the clamped period calculation in Spec `0005`, verifies **AC-5**, **AC-6**.
- Deep link across sign in + Join: Tapping `hearth://join/ABCD23` while signed out stores `pendingInviteCode`, preserves it across Email Magic Link sign in (or cross device email prompt on `/auth/link`), opens Join Household prefilled with `ABCD23`, joins via client `runTransaction` (updating `invites/{code}` and creating `members/{memberId}` + `users/{uid}`), and enters `ready`; verifies **AC-2**, **AC-3**, **AC-5**, **AC-7**.
- Invite rotation & member removal: An admin rotates the invite code (atomically deleting `invites/{oldCode}` and creating `invites/{newCode}`), then removes a member (soft deleting `members/{id}` and deleting `users/{targetUid}`), and a member cannot self remove if they are the last active admin; verifies **AC-6**.
- Offline cold launch: Signed in user with matching `lastSignedInUid` and `bootstrapComplete = true` opens the app offline and transitions directly to `ready`; verifies **AC-4**.
- Bootstrap & lookup failure recovery: `getUserLookup(uid)` or `syncEngine.bootstrap()` fails offline; user sees `bootstrap_error` with Retry Sync and Sign Out, taps Retry Sync when online, and enters `ready`; verifies **AC-8**.
- Security & isolation (`firestore.rules` + client transactions): Non member cannot create `users/{uid}` without a matching `members/{memberId}`, cannot join with a rotated/invalid code, cannot reset `joinRateLimits/{uid}` while blocked, and 5 `not_found` invite attempts block attempt 6 with `rate_limited`; switching to a second Firebase UID or firing `onMembershipRevoked` wipes all 10 local SQLite tables cleanly; verifies **AC-9**, **AC-10**.

## Build plan

Ordered in Tracer Bullet vertical slices:

- [x] 1. Add `auth_session_state` Drizzle schema (`src/db/schema.ts`), generate SQLite migration `0001` (`drizzle/`), update `truncateAllTables()` (`src/db/client.ts`) and affected SQLite test helpers (`__tests__/db/client.test.ts`, `__tests__/helpers/sqlite-test-db.ts`), add `onMembershipRevoked` callback to `src/features/sync/engine.ts`, and build `src/features/auth/session-repository.ts` with singleton upsert and `lastSignedInUid` / `pendingMagicLink*` / `pendingInvite*` helpers, satisfies **AC-2**, **AC-4**, **AC-7**, **AC-10**.
- [x] 2. Add transaction safe per UID failed join rate limiting (`joinRateLimits/{uid}`) in `functions/src/household/handlers.ts` (superseded by step 8 and step 9 for Spark plan), satisfies **AC-9**.
- [x] 3. Implement auth service, `useAuthStore` boot sequence, UID mismatch wipe preserving signed out `pendingInviteCode`, `bootstrap_error` recovery, and `syncEngine` listener wiring, satisfies **AC-1**, **AC-2**, **AC-4**, **AC-8**, **AC-10**.
- [x] 4. Add missing avatar swatch tokens to `src/theme/tokens.json` and `src/theme/tokens.ts`, configure Firebase Hosting static redirect pages (`hosting/public/`), update `app.config.ts` and `.env.example`, and implement `src/app/auth/link.tsx`, `src/app/join/[code].tsx`, and `src/app/_layout.tsx` route guard, satisfies **AC-2**, **AC-3**, **AC-5**, **AC-7**, **AC-10**.
- [x] 5. Build `src/app/(auth)/sign-in.tsx`, `src/app/(onboarding)/index.tsx`, and `src/app/index.tsx` baseline UI, satisfies **AC-1**, **AC-2**, **AC-5**, **AC-6**, **AC-8**, **AC-10**.
- [x] 6. Add Jest and React Native Testing Library tests for the initial Cloud Functions backed auth and onboarding flow, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**, **AC-10**.
- [x] 7. Extend the onboarding control from the completed `1..28` baseline in step 5 to offer `1..31`; keep the boundary calculation aligned with Spec `0005`, and test household creation with day `31`, satisfies **AC-5**, **AC-6**.
- [x] 8. Update `firestore.rules` (via `firestore-rules-author`) to support atomic client side `runTransaction` writes for `createHousehold`, `joinHouseholdByCode`, `rotateInviteCode`, `removeMember`, and `joinRateLimits/{uid}` using `getAfter()` and `existsAfter()` checks, and add Firestore Emulator rules tests covering allowed and denied paths, satisfies **AC-6**, **AC-9**.
- [x] 9. Build `src/features/auth/household-tx.ts` (client side Firestore `runTransaction` implementations for `createHousehold`, `joinHouseholdByCode`, `rotateInviteCode`, and `removeMember` plus `zod` input validation, `DEFAULT_CATEGORIES` seeding, and `joinRateLimits/{uid}` throttling), wire `useAuthStore` (`src/features/auth/store.ts`) to `household-tx.ts`, retire `src/lib/functions-client.ts` household callables, and update Jest tests (`__tests__/features/auth/store.test.ts` and new `household-tx.test.ts`), satisfies **AC-1**, **AC-6**, **AC-8**, **AC-9**.

## Consequences

**Positive**:
- Runs 100% on the free Firebase Spark plan without deploying Cloud Functions v2 or enabling Blaze billing.
- Eliminates `src/lib/functions-client.ts` HTTP `onCall` protocol maintenance and Cloud Functions cold start latency on onboarding.
- Offline cold launch enters immediately without blocking on Firebase network round trips, while `users/{uid}` checks and `bootstrap_error` recovery keep multi device sign in and interrupted onboarding safe.

**Negative / tradeoffs**:
- Failed join attempt increments in `joinRateLimits/{uid}` rely on client cooperation because Firestore Security Rules cannot write to a counter when a client's `get()` on a missing `invites/{code}` fails (mitigated by `allow list: if false` on `invites`, 32^6 code space, and `firestore.rules` blocking `invites` `get` once `blockedUntilMs` is set).
- `functions/src/household/` becomes unused for Spark plan deployments and should be retired or kept only as reference until Spec `0003` is updated.
- Email Magic Link seamless HTTPS in app opening on iOS and Android still requires deploying Firebase Hosting and configuring real Apple Team ID / Android SHA256 fingerprints; Apple Sign In UI remains deferred until pre release.

**Neutral**:
- `truncateAllTables()` truncates 10 SQLite tables, and `src/app/index.tsx` holds an authenticated household summary screen until Slice 1 Feature #6 installs the 4 tab shell.

## Follow-up

- [ ] Update Spec `0003` (`AC-9`, `AC-10`, API surface) to reflect client side Firestore transactions instead of Cloud Functions callables for household membership, and retire `functions/src/household/` if no longer needed
- [ ] `firebase-auth-basics`, `firebase-hosting-basics`, and `firebase-firestore` conventions are not yet captured in area context files (`src/features/auth/AGENTS.md`); consider documenting them there before implementation begins
- [ ] Before iOS App Store release, replace placeholder Apple Team ID and Android SHA256 fingerprints in `hosting/public/.well-known/` and enable the Apple Sign In button (`expo-apple-authentication`, already installed) to satisfy App Store Review Guideline 4.8
- [ ] If a dedicated one tap Copy Invite Code button (independent of the native `Share.share` sheet) is desired later, add `expo-clipboard` in the next EAS native build
