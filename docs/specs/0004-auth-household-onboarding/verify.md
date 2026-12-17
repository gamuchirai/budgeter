# Verify: authentication & household onboarding · spec 0004 · updated 2026-12-06
_Steps derived from spec 0004 acceptance criteria and value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [x] On `/(auth)/sign-in`, tap Continue with Google (confirm `hasPlayServices` on Android and `idToken` exchange) -> expect sign-in success -> AC-1
- [ ] On `/(auth)/sign-in`, submit an email for Magic Link -> expect `pendingMagicLinkEmail` and `pendingMagicLinkSentAtMs` saved in SQLite `auth_session_state`, 60s resend cooldown enforced, and `Use a different email` returning to the form -> AC-1, AC-2
- [ ] Open the returned Email Magic Link on `/auth/link` on the same device -> expect automatic sign in and `pendingMagicLink*` cleared; open on a second device without saved email -> expect inline email prompt on `/auth/link` -> AC-2
- [ ] Visit Firebase Hosting `/auth/link` and `/join/ABCD23` in a browser -> expect `window.location.search` preserved and automatic redirect plus manual Open Hearth link to `hearth://auth/link` and `hearth://join/ABCD23` -> AC-3
- [ ] Cold launch the app offline after completing onboarding (`lastSignedInUid === uid` and `bootstrapComplete === true`) -> expect immediate transition to `ready` (`src/app/index.tsx` showing local household, member, and `syncStatus`) -> AC-4
- [x] Sign in as a new user -> expect `/(onboarding)` Create Household (curated currencies including `MAD`, reset day `1..31`, `displayName` prefill, 8 `avatarPalette` swatches); select day `31` and create the household successfully, then expect Invite Family screen with 6 char code and native `Share.share` sheet (`https://<linkHost>/join/<code>`), then `bootstrapping` -> `ready` -> AC-5, AC-6
- [ ] Open `hearth://join/ABCD23` while signed out -> expect `pendingInviteCode` preserved across sign in (even after a UID mismatch wipe) and prefilled in Join Household; open while `ready` in a household -> expect one household per account prompt with Sign Out and Go Home -> AC-7
- [ ] Simulate offline/transient failure during `getUserLookup` or `syncEngine.bootstrap()` -> expect `bootstrap_error` screen with Retry Sync and Sign Out buttons -> AC-8
- [ ] Sign out, switch to a different Firebase UID, or revoke `users/{uid}` in Firestore mid session (`onMembershipRevoked`) -> expect fenced `wipeLocalData()` truncating all 10 SQLite tables and clean routing to `/(auth)/sign-in` or `/(onboarding)` -> AC-10

## Commands
- [x] `npm run lint && npm run typecheck && npx jest` -> all mobile lint, TypeScript, and 18 Jest suites (79 tests) pass -> AC-1 to AC-8, AC-10
- [x] `npm --prefix functions run lint && npm --prefix functions run typecheck && npm --prefix functions run build` and `Push-Location functions; npx jest; Pop-Location` -> functions lint, build, and 3 Jest suites (18 tests, including 5 `not-found` attempts allowing #5 and blocking #6 with `resource-exhausted`, atomic delete on valid join, and `firestore.rules` `joinRateLimits` client denial) pass -> AC-9

## Acceptance-criteria coverage
- AC-1, AC-2 covered by sign in & `/auth/link` steps · AC-3 covered by Hosting & deep link steps · AC-4 covered by offline cold launch step · AC-5, AC-6 covered by onboarding & callable steps · AC-7 covered by `/join/[code]` steps · AC-8 covered by `bootstrap_error` recovery step · AC-9 covered by functions rate limit tests · AC-10 covered by sign out, UID mismatch, and `onMembershipRevoked` steps
