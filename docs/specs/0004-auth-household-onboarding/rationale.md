# 0004. Authentication and household onboarding (rationale)

## Context

Hearth needs a passwordless authentication and household onboarding flow for iOS and Android before any family finance screen can load household data. Foundations (`0001`, `0002`, `0003`) already installed `@react-native-firebase/auth`, `@react-native-google-signin/google-signin`, `expo-apple-authentication`, Drizzle SQLite, `wipeLocalData()`, Firestore Security Rules, and the `createHousehold` and `joinHouseholdByCode` Cloud Functions v2 callables.

Three constraints shape this design. First, Hearth follows an offline first architecture where SQLite is the sole UI read store, so returning users must enter the app offline while new devices or interrupted sign ups must resolve `users/{uid}` and complete initial sync safely. Second, Firebase retired Dynamic Links, so Email Magic Links and web invite links need a Firebase Hosting domain and redirect fallback into the `hearth://` scheme. Third, sensitive PII (email addresses, auth tokens) and multi tenant household boundaries require strict cross account wiping on shared phones and brute force protection on 6 character invite codes.

## Options considered

### Option 1: Firebase Auth with Email Magic Link, Google Sign In, and typed Cloud Functions onboarding

Use `@react-native-firebase/auth` for Email Magic Link (`sendSignInLinkToEmail`), `@react-native-google-signin/google-signin` for Google Sign In (deferring Apple Sign In UI for Slice 1), a new local SQLite `auth_session_state` table for pending email/invite state and UID tracking, a lightweight `fetch` wrapper for `createHousehold` and `joinHouseholdByCode`, a static Firebase Hosting redirect site, and a Firestore backed per UID join rate limit.

**Pros**:
- Requires zero new native npm dependencies and zero EAS dev client rebuilds.
- Reuses Firebase Auth's built in passwordless email delivery with no external email vendor or secret API keys.
- Keeps all local state inside SQLite so `wipeLocalData()` clears everything atomically in one transaction.

**Cons**:
- Email Magic Link asks users to leave the app to tap an email link, and seamless Universal/App Links require real Apple Team ID and Android SHA256 config before production release.
- Deferring Apple Sign In UI means an extra small pass is needed before public iOS App Store submission.

### Option 2: Custom 6 digit Email OTP via Cloud Functions and third party email vendor

Build custom Cloud Functions endpoints to generate, hash, store, and verify 6 digit email codes sent through Resend or Postmark, issuing Firebase custom auth tokens upon verification.

**Pros**:
- Users stay inside the app typing a 6 digit code without switching to an email app or relying on Universal Links.
- Works identically across iOS and Android without Firebase Hosting link routing.

**Cons**:
- Introduces a new external email vendor, DNS setup (SPF/DKIM), API secret management, and custom token minting logic that increases security surface and operational cost.

### Option 3: Install `@react-native-firebase/functions` and `expo-secure-store`

Add native packages for Cloud Functions `httpsCallable` and encrypted key value storage alongside Google and Apple Sign In UI on day one.

**Pros**:
- Uses the official Firebase Functions client SDK instead of a custom `fetch` wire wrapper and ships Apple Sign In immediately.

**Cons**:
- Forces an immediate native dev client rebuild (`eas build` / `expo prebuild`) and splits local auth/onboarding state across two different persistence stores (`expo-secure-store` and SQLite).

## Rationale

Option 1 fits Hearth's current stack and Slice 1 constraints cleanly without adding operational sprawl. Since `@react-native-firebase/auth` already stores sensitive refresh and ID tokens natively in iOS Keychain and Android SharedPreferences, persisting only non secret onboarding state (`lastSignedInUid`, `pendingMagicLinkEmail`, `pendingInviteCode`) inside SQLite avoids splitting local storage across `expo-secure-store` and guarantees `truncateAllTables()` leaves zero residue on account switch or sign out.

Choosing Firebase Email Magic Link over a custom 6 digit Email OTP Cloud Function removes an entire external email vendor and custom token minting surface while still delivering passwordless login; the tradeoff of switching out to an email app is mitigated by storing `pendingMagicLinkEmail` locally for one tap completion and providing a Firebase Hosting `hearth://auth/link` fallback page for local development. Similarly, calling `createHousehold` and `joinHouseholdByCode` over Firebase's documented `onCall` HTTP JSON protocol avoids a native dev client rebuild for just two onboarding endpoints, and managing `joinRateLimits/{uid}` transactionally (deleted inside the join transaction on success, updated in its own transaction on `not-found` failure) closes invite guessing without requiring Firebase App Check setup up front.
