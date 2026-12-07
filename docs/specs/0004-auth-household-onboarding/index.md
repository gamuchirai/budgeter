# 0004. Authentication and household onboarding

**Date**: 2026-12-06
**Status**: In Progress

## Summary

Hearth lets family members sign in without passwords using either Google Sign In or an Email Magic Link (a one tap sign in link sent to your inbox). Once signed in, new users can create a household or join an existing one with a six character invite code or tapped invite link, while existing members enter the app immediately even when offline. All household data stays isolated to one family per account, and switching accounts wipes local device storage before loading the next user.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Requirements

**User stories**:
- As a family member, I want to sign in without remembering a password using Google or an email link so getting started on my phone feels effortless.
- As the first adult in a family, I want to create a household with sensible defaults and immediately share a six character invite code or link with my partner.
- As an invited family member, I want to tap an invite link or type a six character code to join my family, stay signed in across app restarts (even offline), and never risk seeing another account's records on a shared device.

**Acceptance criteria**:
- **AC-1**: Users can sign in passwordlessly using Google Sign In (`@react-native-google-signin/google-signin`, checking `hasPlayServices` on Android and verifying a non null `idToken`) on iOS and Android or Firebase Email Magic Link (`sendSignInLinkToEmail` + `signInWithEmailLink`), with Apple Sign In UI explicitly deferred from Slice 1 while preserving Firebase Auth's one account per email linking behavior; all provider and callable errors map to a typed `Result<T, AuthError>` contract with a benign `cancelled` code.
- **AC-2**: Requesting an Email Magic Link normalizes the address (`trim().toLowerCase()`), persists `pendingMagicLinkEmail` and `pendingMagicLinkSentAtMs` in SQLite (`auth_session_state`), enforces a `60000ms` (60 second) resend cooldown, and shows a waiting confirmation view (including a Use a different email action); opening the returned link on `src/app/auth/link.tsx` captures the full URL via `Linking.useURL()` / `Linking.getInitialURL()`, completes sign in automatically if the saved email exists, prompts directly on `/auth/link` for the email if missing (cross device open), and clears `pendingMagicLinkEmail` and `pendingMagicLinkSentAtMs` on any successful sign in.
- **AC-3**: A Firebase Hosting site (`hosting/public/`) configured in `firebase.json` (`rewrites` for `/join/**` and `/auth/link/**`, `Content-Type: application/json` header on `/.well-known/apple-app-site-association`, plus optional `emulators.hosting` on port `5000`) preserves query parameters (`window.location.search`) and renders both an automatic redirect and a manual Open Hearth link to `hearth://auth/link` and `hearth://join/<code>`, paired with build time `associatedDomains` and Android `autoVerify: true` `intentFilters` in `app.config.ts`.
- **AC-4**: On cold launch, `_layout.tsx` triggers `useAuthStore.initialize()` (`initializeDatabase()` -> `ensureAuthReady()` -> `auth.authStateReady()`), trusting the persisted Firebase Auth session plus local SQLite `households`, `members`, `sync_state`, and `auth_session_state` (`lastSignedInUid === uid && bootstrapComplete === true`) so an already onboarded user enters `ready` immediately offline, immediately calling `syncEngine.recoverStaleInFlight()`, `syncEngine.startListeners(householdId, uid)`, and non blocking `syncEngine.pullAndFlush(householdId, uid)` (or showing a retryable `db_error` view if SQLite initialization fails).
- **AC-5**: When a Firebase user has no complete local household yet, the client queries `users/{uid}` in Firestore: if missing, the user routes to `/(onboarding)` to either Create Household (blank `name`, curated base currency `['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'ZAR', 'MAD', 'JPY', 'INR']` defaulting to `'USD'`, integer reset day `1..31` defaulting to `1`, editable `displayName` prefilled from Google profile or email prefix truncated to 60 chars, and editable `avatarColor` swatch defaulting to `#3B28CC`) or Join Household (6 character uppercase code from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, `displayName`, and `avatarColor`); if `users/{uid}` already exists, the client enters `bootstrapping` and runs `syncEngine.bootstrap(householdId, uid)` followed by `syncEngine.startListeners(householdId, uid)` without reentering Create or Join. Period calculations clamp each monthly boundary to that month's last calendar day as defined in Spec `0005`.
- **AC-6**: Submitting Create or Join calls `createHousehold` or `joinHouseholdByCode` (`functions/src/household/`) via a typed `fetch` wrapper over the Firebase `onCall` HTTP JSON wire protocol (`{ data }`, `{ result }`, `{ error: { status, message } }`, `15000ms` timeout, Android emulator `10.0.2.2` loopback remapping) with `Authorization: Bearer <idToken>`, requiring zero new native dependencies; after `createHousehold` succeeds, an Invite Family confirmation step displays the new 6 character code and native `Share.share` sheet (sharing the `https://<linkDomain>/join/<code>` link and code) before entering `bootstrapping`.
- **AC-7**: `src/app/join/[code].tsx` (exempt from `_layout.tsx` auto redirects and gated on `status !== 'initializing'`) normalizes and validates `[code]` against `^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$` (showing an invalid code fallback with manual entry): if signed out, `auth_session_state.pendingInviteCode` persists across sign in (even across a UID mismatch wipe) and prefills Join; if signed in without a household, it routes to Join prefilled; if the user already belongs to an active household, `src/app/join/[code].tsx` displays an explanatory prompt stating one household per account with Sign Out and Go Home actions.
- **AC-8**: If `users/{uid}` lookup fails offline/transiently during startup or sign in, or if `syncEngine.bootstrap()` fails after `createHousehold` or `joinHouseholdByCode` succeeds on the server, the app enters `bootstrap_error` and displays a dedicated recovery screen with Retry Sync and Sign Out buttons rather than falsely routing to Create or Join (which would fail with `already-exists`).
- **AC-9**: `joinHouseholdByCode` enforces per UID failed join attempt throttling (`joinRateLimits/{uid}` in Firestore, Admin SDK only, client access denied in `firestore.rules`): within a fixed `900000ms` (15 minute) window anchored at `windowStartedAtMs`, only `not-found` lookup failures increment `failedAttempts` inside a dedicated `db.runTransaction(...)` (never `invalid-argument` or `already-exists`); the 5th failed lookup sets `blockedUntilMs = nowMs + 900000` while returning `not-found`, subsequent attempts before `blockedUntilMs` fail immediately with `resource-exhausted`, and a successful join atomically deletes `joinRateLimits/{uid}` inside the join transaction.
- **AC-10**: Signing out (including `GoogleSignin.signOut()`), detecting a Firebase UID mismatch against `auth_session_state.lastSignedInUid` or local `members`, losing Firebase Auth unexpectedly (`onAuthStateChanged(null)`), or receiving mid session `users/{uid}` eviction via `syncEngine`'s explicit `onMembershipRevoked` callback runs fenced `wipeLocalData()` (truncating all 10 SQLite tables including `auth_session_state`), resets auth and sync stores, and routes cleanly to `/(auth)/sign-in` or `/(onboarding)`.

## Decision

**Chosen option**: Option 1: Firebase Auth with Email Magic Link, Google Sign In, and typed Cloud Functions onboarding

We will build passwordless authentication using `@react-native-firebase/auth` (Email Magic Link) and `@react-native-google-signin/google-signin` (Google Sign In), route deep links and auth gating through Expo Router (`(auth)`, `(onboarding)`, `join/[code]`, `auth/link`) backed by a local SQLite `auth_session_state` singleton table, call existing Cloud Functions v2 `onCall` endpoints via a lightweight `fetch` Bearer wrapper, and protect `joinHouseholdByCode` with a transaction safe Firestore per UID failed attempt throttle.

**Implementation skills**: `expo-router` (`expo/skills`, `.agents/skills/expo-router/`) · `expo-design-system` (`expo/skills`, `.agents/skills/expo-design-system/`) · `styling-nativewind-v4-expo` (`tristanmanchester/agent-skills`, `.agents/skills/styling-nativewind-v4-expo/`) · `firebase-auth-basics` (`firebase/plugin`, `C:\Users\DoddleLearnZW\.gemini\config\plugins\firebase\skills\firebase_auth_basics\`) · `firebase-hosting-basics` (`firebase/plugin`, `C:\Users\DoddleLearnZW\.gemini\config\plugins\firebase\skills\firebase_hosting_basics\`)

## Feature design

**Data model sketch**:

*Net new local only SQLite table (`src/db/schema.ts`, added to `truncateAllTables()`)*:

| Table | PK | Fields & constraints |
|---|---|---|
| `auth_session_state` | `id` (`integer`, singleton `1`) | `lastSignedInUid` (`text` null), `pendingMagicLinkEmail` (`text` null), `pendingMagicLinkSentAtMs` (`integer` null), `pendingInviteCode` (`text` null), `pendingInviteReceivedAtMs` (`integer` null, informational, no TTL), `updatedAtMs` (`integer` req). Upserted by `id = 1` because `truncateAllTables()` removes row `1`. |

*Net new Firestore security collection (Admin SDK only, client access denied)*:

| Collection | Doc ID | Fields & rules |
|---|---|---|
| `joinRateLimits/{uid}` | Firebase Auth `uid` | `failedAttempts` (`number` int, `>= 0`), `windowStartedAtMs` (`number` int), `blockedUntilMs` (`number` int null), `updatedAtMs` (`number` int). Fixed `900000ms` window anchored at `windowStartedAtMs`; deleted atomically inside successful join transaction; updated inside its own `db.runTransaction(...)` on `not-found` failure (`failedAttempts >= 5` sets `blockedUntilMs = nowMs + 900000`). |

*Token extension (`src/theme/tokens.json` & `src/theme/tokens.ts`)*:
- Add missing swatch tokens to `colors` / `avatarPalette` so all 8 onboarding swatches (`#3B28CC`, `#10B981`, `#F26D5B`, `#F5A623`, `#3B82F6`, `#EC4899`, `#6366F1`, `#8B5CF6`) come strictly from `tokens.json` without inline hex literals.

*Existing entities reused unchanged (from Spec `0003`)*: `users/{uid}`, `invites/{inviteCode}`, `households`, `members`.

**State transitions**:

App auth and onboarding state machine (`useAuthStore.status`):
- `initializing` -> `db_error` (`initializeDatabase()` fails; shows Retry / Wipe Local Storage action)
- `initializing` -> `signed_out` (no Firebase `currentUser`)
- `initializing` -> `ready` (cached Firebase `currentUser` matches `auth_session_state.lastSignedInUid` and active local `members` plus `households` rows exist with `sync_state.bootstrapComplete === true`; immediately invokes `syncEngine.recoverStaleInFlight()`, `syncEngine.startListeners(householdId, uid)`, and non blocking `syncEngine.pullAndFlush(householdId, uid)`)
- `initializing` -> `needs_onboarding` (Firebase `currentUser` exists, UID check passed or wiped, and Firestore `users/{uid}` returns `null`)
- `initializing` -> `bootstrapping` (Firebase `currentUser` exists, local household absent or incomplete, and Firestore `users/{uid}` exists)
- `initializing` | `signed_out` -> `bootstrap_error` (Firestore `getUserLookup(uid)` fails offline or transiently)
- `signed_out` -> `needs_onboarding` | `bootstrapping` | `bootstrap_error` (on Google Sign In or Email Magic Link completion; clears `pendingMagicLinkEmail` and `pendingMagicLinkSentAtMs`, runs `wipeLocalData()` first if `lastSignedInUid` belonged to a different UID while preserving any signed out `pendingInviteCode`, then writes `lastSignedInUid = uid`)
- `needs_onboarding` -> `invite_created` (after `createHousehold` succeeds; clears `pendingInviteCode`, displays 6 char code and share CTA)
- `invite_created` -> `bootstrapping` (user taps Continue)
- `needs_onboarding` -> `bootstrapping` (after `joinHouseholdByCode` succeeds; clears `pendingInviteCode`)
- `bootstrapping` -> `ready` (when `syncEngine.bootstrap(householdId, uid)` succeeds; starts `syncEngine.startListeners(householdId, uid)`)
- `bootstrapping` -> `bootstrap_error` (when `syncEngine.bootstrap(...)` or `getUserLookup(uid)` fails; Retry Sync transitions back to `bootstrapping`)
- `ready` | `bootstrapping` | `bootstrap_error` | `needs_onboarding` | `invite_created` -> `signed_out` (user signs out or unexpected `onAuthStateChanged(null)` fires; runs `GoogleSignin.signOut()` and fenced `wipeLocalData()`)
- `ready` -> `needs_onboarding` (`syncEngine` fires `onMembershipRevoked` after `users/{uid}` deletion or `PERMISSION_DENIED` pull eviction; re stamps `lastSignedInUid = uid` after wipe)

**API surface**:

| Surface | Method / Signature | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `createHousehold` | Cloud Function `onCall` (`POST .../createHousehold`) | `name`, `baseCurrency`, `budgetResetDay` (integer `1..31`), `displayName`, `avatarColor` | `{ householdId, memberId, inviteCode }` | Firebase ID token (`Bearer`) | `unauthenticated`, `already-exists`, `invalid-argument`, `network_error` |
| `joinHouseholdByCode` | Cloud Function `onCall` (`POST .../joinHouseholdByCode`) | `inviteCode` (6 chars), `displayName`, `avatarColor` | `{ householdId, memberId }` | Firebase ID token (`Bearer`) | `unauthenticated`, `already-exists`, `not-found`, `resource-exhausted`, `invalid-argument` |
| Firebase Auth Google | `hasPlayServices()` + `GoogleSignin.signIn()` + `signInWithCredential()` | Google ID token | `Result<FirebaseUser, AuthError>` | Public provider flow | `cancelled`, `play_services_unavailable`, `config_error`, `network_error` |
| Firebase Auth Magic Link | `sendSignInLinkToEmail()` + `signInWithEmailLink()` | `email`, `ActionCodeSettings`, full incoming URL | `Result<FirebaseUser, AuthError>` | Public email flow | `invalid_email`, `expired_link`, `invalid_link`, `missing_email`, `rate_limited` |
| `syncEngine.onMembershipRevoked` | Callback registration on `SyncEngine` | Listener `(householdId) => void` | Triggers auth store transition to `needs_onboarding` | Internal sync | Never throws back into `runPullInternal` |
| Expo Router routes | `/(auth)/sign-in`, `/(onboarding)/index`, `/join/[code]`, `/auth/link`, `/` | Deep link param `code` or URL query params | Route render / redirect | Guarded in `_layout.tsx` | Exempts `/join/[code]`, `/auth/link`, and `__DEV__` `/design-system` |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Cloud Functions `onCall` URL | `https://${region}-${projectId}.cloudfunctions.net/${name}` or `http://${emulatorHost}:5001/${projectId}/${region}/${name}` | `projectId` from `getApp().options.projectId`; `region` from `EXPO_PUBLIC_FIREBASE_FUNCTIONS_REGION` (default `'us-central1'`); `emulatorHost` from `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST` else `Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1'` |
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
- Failed join attempts in `joinHouseholdByCode` must persist even though invalid invite lookups throw `HttpsError`. Rate limit counter updates in `joinRateLimits/{uid}` run inside their own `db.runTransaction(...)` outside the rolled back join transaction; successful joins delete `joinRateLimits/{uid}` atomically inside the join transaction.
- Every Auth and Cloud Functions failure returns `Result<T, AuthError>` (`AuthErrorCode` union: `'cancelled' | 'invalid_email' | 'expired_link' | 'invalid_link' | 'missing_email' | 'play_services_unavailable' | 'network_error' | 'rate_limited' | 'already_exists' | 'not_found' | 'invalid_argument' | 'unauthenticated' | 'config_error' | 'unknown'`).
- Eviction notifications fire via `syncEngine`'s explicit `onMembershipRevoked` callback (never from `truncateAllTables()`), preventing deadlocks inside `runPullInternal` and distinguishing sign out wipes from server membership revocation.

**Security model**:
- **Scope**: Personal PII (email address, display name, Firebase Auth tokens) and household tenancy isolation (`users/{uid}`, `households/{householdId}`).
- **Firebase Auth**: Passwordless only (Google Sign In + Email Magic Link) with one account per email linking enabled; native token persistence managed by `@react-native-firebase/auth` (iOS Keychain / Android SharedPreferences).
- **Cloud Functions & Firestore Rules**: `createHousehold` and `joinHouseholdByCode` require valid `request.auth.uid` and enforce one active household per UID (`users/{uid}`). `joinRateLimits/{uid}` denies all client read/write access (`allow read, write: if false;`) and blocks brute force invite guessing after 5 `not-found` attempts per 15 minute fixed window.
- **Account isolation**: `wipeLocalData()` runs behind the `syncEngine` wipe fence on sign out, UID mismatch, unexpected `onAuthStateChanged(null)`, or `users/{uid}` deletion, truncating all 10 SQLite tables including `auth_session_state`.

**Configuration required**:
- `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`: Web OAuth 2.0 client ID from Firebase Console passed to `GoogleSignin.configure()`.
- `EXPO_PUBLIC_FIREBASE_AUTH_LINK_DOMAIN` (optional): HTTPS origin for Email Magic Link and web invite links (defaults to `https://<projectId>.firebaseapp.com`).
- `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST` (optional): Override host IP for physical device testing against local emulators (defaults to `10.0.2.2` on Android, `127.0.0.1` on iOS).
- `EXPO_PUBLIC_USE_FIREBASE_EMULATOR` (existing in `.env.example`): Connects `@react-native-firebase/auth` (`9099`) and routes `onCall` fetch requests (`5001`).
- `firebase.json` `hosting` block (`public: "hosting/public"`, `rewrites` for `/join/**` and `/auth/link/**`, JSON header for `/.well-known/apple-app-site-association`, `emulators.hosting` port `5000`) + `hosting/public/` static redirect HTML and `.well-known/` files.
- `app.config.ts` `ios.associatedDomains` and `android.intentFilters` (`autoVerify: true` for `/auth/link` and `/join`).

**Critical test scenarios**:
- Happy path (Google / Magic Link + Create): New user signs in, creates a household with `MAD` currency and reset day `5`, views the Invite Family code and shares `https://<domain>/join/<code>`, taps Continue, completes `syncEngine.bootstrap()`, starts listeners, and lands on `ready` with local SQLite populated; verifies **AC-1**, **AC-2**, **AC-5**, **AC-6**.
- Household creation with a late reset day: A signed in user selects reset day `31`, creates a household successfully, and receives the Invite Family confirmation; the callable accepts the value and the stored household is ready for the clamped period calculation in Spec `0005`, verifies **AC-5**, **AC-6**.
- Deep link across sign in + Join: Tapping `hearth://join/ABCD23` while signed out stores `pendingInviteCode`, preserves it across Email Magic Link sign in (or cross device email prompt on `/auth/link`), opens Join Household prefilled with `ABCD23`, joins successfully, and enters `ready`; verifies **AC-2**, **AC-3**, **AC-5**, **AC-7**.
- Offline cold launch: Signed in user with matching `lastSignedInUid` and `bootstrapComplete = true` opens the app offline and transitions directly to `ready`; verifies **AC-4**.
- Bootstrap & lookup failure recovery: `getUserLookup(uid)` or `syncEngine.bootstrap()` fails offline; user sees `bootstrap_error` with Retry Sync and Sign Out, taps Retry Sync when online, and enters `ready`; verifies **AC-8**.
- Security & isolation: 5 `not-found` invite attempts in `joinHouseholdByCode` allow attempt 5 with `not-found` and block attempt 6 with `resource-exhausted` (concurrent safe, clearing on valid join); switching to a second Firebase UID or firing `onMembershipRevoked` wipes all 10 local SQLite tables cleanly; verifies **AC-9**, **AC-10**.

## Build plan

Ordered in Tracer Bullet vertical slices:

- [x] 1. Add `auth_session_state` Drizzle schema (`src/db/schema.ts`), generate SQLite migration `0001` (`drizzle/`), update `truncateAllTables()` (`src/db/client.ts`) and affected SQLite test helpers (`__tests__/db/client.test.ts`, `__tests__/helpers/sqlite-test-db.ts`), add `onMembershipRevoked` callback to `src/features/sync/engine.ts`, and build `src/features/auth/session-repository.ts` with singleton upsert and `lastSignedInUid` / `pendingMagicLink*` / `pendingInvite*` helpers, satisfies **AC-2**, **AC-4**, **AC-7**, **AC-10**.
- [x] 2. Add transaction safe per UID failed join rate limiting (`joinRateLimits/{uid}`) in `functions/src/household/handlers.ts` (atomic delete on join success, transactional increment on `not-found` blocking attempt 6+), deny client access to `joinRateLimits` in `firestore.rules`, and add Jest unit + rules tests, satisfies **AC-9**.
- [x] 3. Implement `src/lib/functions-client.ts` (typed `fetch` `onCall` wrapper with `{ data }`/`{ result }`/`{ error }` mapping, `15000ms` timeout, and Android `10.0.2.2` loopback), update `src/lib/firebase.ts` (`ensureAuthReady()` with Auth Emulator and `GoogleSignin.configure()`), and build `src/features/auth/errors.ts`, `src/features/auth/auth-service.ts` (Google Sign In v17, Email Magic Link with 60s cooldown, Sign Out), and `src/features/auth/store.ts` (`useAuthStore` boot sequence, UID mismatch wipe preserving signed out `pendingInviteCode`, `bootstrap_error` recovery, and `syncEngine` listener wiring), satisfies **AC-1**, **AC-2**, **AC-4**, **AC-6**, **AC-8**, **AC-10**.
- [x] 4. Add missing avatar swatch tokens to `src/theme/tokens.json` and `src/theme/tokens.ts`, configure Firebase Hosting static redirect pages (`hosting/public/auth/link/index.html`, `hosting/public/join/index.html`, `.well-known/` stubs, `firebase.json` `hosting` + `emulators.hosting`), update `app.config.ts` build time `associatedDomains` / `intentFilters` and `.env.example`, and implement `src/app/auth/link.tsx` (`Linking.useURL()` + cross device email prompt), `src/app/join/[code].tsx` (code validation + already in household conflict UI), and `src/app/_layout.tsx` route guard, satisfies **AC-2**, **AC-3**, **AC-5**, **AC-7**, **AC-10**.
- [x] 5. Build `src/app/(auth)/sign-in.tsx` (Google Sign In, Email Magic Link form, waiting + 60s resend + Use a different email state), `src/app/(onboarding)/index.tsx` (Create Household with curated currencies including `MAD`, reset day `1..28`, color swatches; Join Household with 6 char normalization; Invite Family confirmation with `Share.share`; `bootstrap_error` Retry/Sign Out screen), and update `src/app/index.tsx` to display local SQLite household, member, `syncStatus`, Sign Out, and `__DEV__` UI Showcase link, satisfies **AC-1**, **AC-2**, **AC-5**, **AC-6**, **AC-8**, **AC-10**.
- [x] 6. Add Jest and React Native Testing Library tests covering `auth_session_state` persistence and 10 table wipe, `functions-client` envelope and Android emulator mapping, `useAuthStore` offline cold boot / UID mismatch / `onMembershipRevoked` / `bootstrap_error`, deep link `/auth/link` and `/join/[code]` flows, and `(auth)` / `(onboarding)` UI screens, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**, **AC-10**.
- [ ] 7. Extend the onboarding control from the completed `1..28` baseline in step 5 to offer `1..31`; use the callable, repository, sync schema, and Firestore validation owned by Spec `0003`, keep the boundary calculation aligned with Spec `0005`, and test household creation with day `31`. Step 5 records the shipped baseline, not the expanded range, satisfies **AC-5**, **AC-6**.

## Consequences

**Positive**:
- Zero new native packages or dev client rebuilds are required for Cloud Functions calls, local auth persistence, or share actions (custom scheme `hearth://` links work immediately while HTTPS Universal/App Links activate on the next native dev build).
- Offline cold launch enters immediately without blocking on Firebase network round trips, while server `users/{uid}` checks and `bootstrap_error` recovery keep multi device sign in and interrupted onboarding safe.
- Transaction safe per UID join throttling closes invite code guessing without exposing `invites/{code}` or requiring Firebase App Check up front.

**Negative / tradeoffs**:
- Email Magic Link seamless HTTPS in app opening on iOS and Android requires deploying the Firebase Hosting site, verifying real Apple Team ID (`apple-app-site-association`) and Android SHA256 (`assetlinks.json`), and rebuilding the native dev client; local dev relies on the `hearth://` redirect page fallback.
- Calling `onCall` via `fetch` means client code maintains a small protocol wrapper instead of using `@react-native-firebase/functions`, though the surface is only two onboarding endpoints.
- Apple Sign In UI is deferred; before public iOS App Store submission alongside Google Sign In, a pre release pass must enable Apple Sign In per App Store Guideline 4.8.

**Neutral**:
- `truncateAllTables()` now truncates 10 SQLite tables instead of 9, and `src/app/index.tsx` holds an authenticated household summary screen until Slice 1 Feature #6 installs the 4 tab shell.

## Follow-up

- [ ] `firebase-auth-basics` and `firebase-hosting-basics` conventions are not yet captured in area context files (`src/features/auth/AGENTS.md` and `functions/AGENTS.md`); consider documenting auth and Hosting patterns there before implementation begins (do not add area specific conventions to root `AGENTS.md`)
- [ ] Before iOS App Store release, replace placeholder Apple Team ID and Android SHA256 fingerprints in `hosting/public/.well-known/` and enable the Apple Sign In button (`expo-apple-authentication`, already installed) to satisfy App Store Review Guideline 4.8
- [ ] If a dedicated one tap Copy Invite Code button (independent of the native `Share.share` sheet) is desired later, add `expo-clipboard` in the next EAS native build
