# Auth and Household Onboarding

Passwordless authentication (Google Sign In and Email Magic Link), SQLite session state, and the household creation or join flow.

## Files

- `src/features/auth/store.ts`: `useAuthStore` state machine (`initializing`, `db_error`, `signed_out`, `needs_onboarding`, `invite_created`, `bootstrapping`, `bootstrap_error`, `ready`).
- `src/features/auth/auth-service.ts`: Firebase Auth wrappers for Google Sign In, Magic Link request and completion, and sign out.
- `src/features/auth/session-repository.ts`: SQLite `auth_session_state` persistence for `lastSignedInUid`, `pendingMagicLink*`, and `pendingInviteCode`.
- `src/features/auth/errors.ts`: Typed `AuthError` mapping (including benign `cancelled` codes).

## Conventions

- Return `Result<T, AuthError>` for expected auth and callable failures; never throw raw provider errors to UI routes.
- On cold launch or UID change, run fenced `wipeLocalData()` before loading a different user so household records never leak across accounts.
- Preserve `pendingInviteCode` across UID mismatch wipes so deep link joins survive account switching.
- Governing spec: [0004](../../docs/specs/0004-auth-household-onboarding/index.md).

## Commands

```bash
npx jest __tests__/features/auth/ __tests__/app/auth-onboarding.test.tsx
```

_Drafted by /sync from the introducing change, worth a quick human pass._
