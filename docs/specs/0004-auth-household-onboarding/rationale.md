# 0004. Authentication and household onboarding (rationale)

## Context

Hearth needs a passwordless authentication and household onboarding flow for iOS and Android before any family finance screen can load household data. Foundations (`0001`, `0002`, `0003`) installed `@react-native-firebase/auth`, `@react-native-google-signin/google-signin`, `expo-apple-authentication`, Drizzle SQLite, `wipeLocalData()`, and Firestore Security Rules, and originally placed `createHousehold`, `joinHouseholdByCode`, `rotateInviteCode`, and `removeMember` in Firebase Cloud Functions v2 callables.

Deploying Cloud Functions v2 requires upgrading the Firebase project from the free Spark plan to the paid Blaze plan (and enabling Cloud Build / Artifact Registry). Keeping Hearth runnable on the free Firebase Spark plan removes billing prerequisites for development and family self hosting while keeping the same offline first SQLite architecture, Firebase Hosting redirect pages, and strict household isolation.

Three constraints shape this design. First, Hearth follows an offline first architecture where SQLite is the sole UI read store, so returning users must enter the app offline while new devices or interrupted sign ups must resolve `users/{uid}` and complete initial sync safely. Second, Firebase retired Dynamic Links, so Email Magic Links and web invite links need a Firebase Hosting domain and redirect fallback into the `hearth://` scheme. Third, sensitive PII (email addresses, auth tokens) and multi tenant household boundaries require strict cross account wiping on shared phones, atomic household/member/invite mutations, and protection against guessing 6 character invite codes without server side callables.

## Options considered

### Option 1: Client side Firestore transactions with atomic `firestore.rules` (Spark plan)

Replace all four household Cloud Functions (`createHousehold`, `joinHouseholdByCode`, `rotateInviteCode`, `removeMember`) with `@react-native-firebase/firestore` modular `runTransaction` calls directly from the mobile app, enforcing every cross document invariant in `firestore.rules` using `getAfter()` and `existsAfter()`. Keep `@react-native-firebase/auth` for Email Magic Link, `@react-native-google-signin/google-signin` for Google Sign In, the local SQLite `auth_session_state` table, and the static Firebase Hosting redirect site.

**Pros**:
- Runs 100% on the free Firebase Spark plan with zero Cloud Functions deployments, zero Blaze billing requirement, and zero `fetch` `onCall` wire protocol code.
- Reuses `@react-native-firebase/firestore` (already installed with `persistence: false`) and requires zero new native npm dependencies or EAS dev client rebuilds.
- Keeps all household creation, join, invite rotation, and member removal writes atomic via Firestore `runTransaction` and `firestore.rules` `getAfter()` / `existsAfter()` checks.

**Cons**:
- `joinRateLimits/{uid}` increments on `not-found` depend on client cooperation, because Firestore Security Rules cannot mutate a counter document when a client's `get()` on a missing `invites/{code}` fails (though `firestore.rules` still enforces monotonic increments, blocks `invites/{code}` reads once `blockedUntilMs` is set, and denies `invites` `list` queries).
- Client transactions cannot execute server style `tx.get(query)` inside a transaction, so self removal's "at least one other active admin remains" check queries active admins first and verifies the remaining admin document inside `runTransaction` via `tx.get()`.

### Option 2: Keep Cloud Functions v2 callables on the Blaze plan

Retain `functions/src/household/` (`createHousehold`, `joinHouseholdByCode`, `rotateInviteCode`, `removeMember`) and the `fetch` `onCall` wrapper in `src/lib/functions-client.ts`, requiring every Firebase project environment to enable Blaze billing.

**Pros**:
- Server side Admin SDK executes `joinRateLimits/{uid}` increments and `tx.get(query)` admin checks in an untrusted client proof environment.
- No changes needed to `firestore.rules` for `users/{uid}` or `invites/{code}` writes.

**Cons**:
- Blocks deployment and testing against live Firebase on the free Spark plan.
- Forces maintaining a separate `functions/` TypeScript build and a custom HTTP `onCall` protocol wrapper just for four membership operations.

### Option 3: Custom 6 digit Email OTP via external backend

Move onboarding and passwordless email auth to an external Node server or third party auth provider.

**Pros**:
- Avoids Firebase Spark vs Blaze limits and Email Magic Link app switching.

**Cons**:
- Introduces external hosting, database, email vendor secrets, and custom Firebase token minting that contradict the Firebase BaaS stack in Spec `0001`.

## Rationale

Option 1 fits Hearth's current stack and free Spark plan goal cleanly. Because `@react-native-firebase/firestore` is already initialized with `persistence: false`, moving `createHousehold`, `joinHouseholdByCode`, `rotateInviteCode`, and `removeMember` into client side `runTransaction` helpers removes both Cloud Functions v2 deployment and the `onCall` HTTP wrapper (`src/lib/functions-client.ts`) with zero new native packages.

Firestore Security Rules' `getAfter()` and `existsAfter()` primitives enforce the critical cross document invariants atomically: `users/{uid}` can only be created alongside an active `members/{memberId}` document for that same UID, joining an existing household requires updating the active `invites/{inviteCode}` document in the same transaction (proving the caller holds the current invite code without exposing `households/{householdId}` to non members), `rotateInviteCode` requires deleting the old `invites/{oldCode}` document atomically, and `removeMember` requires deleting `users/{targetUid}` alongside soft deleting `members/{memberId}`. Accepting client cooperative `joinRateLimits/{uid}` increments is a deliberate, low risk tradeoff given 32^6 (over 1 billion) possible codes, `allow list: if false` on `invites`, and Firestore Rules blocking `invites` `get` once `blockedUntilMs` is active.
