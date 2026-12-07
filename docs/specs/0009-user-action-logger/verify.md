# Verify: Centralized user action and feedback logger · spec 0009 · updated 2026-12-07
_Steps derived from spec 0009 standard definition and rollout. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Run `npx expo start --dev-client` and perform sign in, onboarding, Quick Add transaction save, budget save, and loan payment flows -> `[Hearth][<scope>][<kind>]` lines print with unmasked metadata in Metro
- [ ] Run `adb logcat *:S ReactNative:V ReactNativeJS:V` during the same flows on Android -> action, feedback, state, and SQLite or sync timing lines appear cleanly
- [ ] Exercise warning and error paths in a release build (`__DEV__ === false`, EAS `preview` or `production`) -> `action`, `feedback`, `state`, and `debug` are suppressed while `warn` and `error` redact sensitive fields and URL query values

## Commands
- [ ] `npm run typecheck` -> passes with zero errors
- [ ] `npm run lint` -> passes with `no-console` enforced on `src/` (exempting `src/lib/logger.ts` and `__tests__/**`)
- [ ] `npx jest` -> all suites pass including `__tests__/lib/logger.test.ts` and `__tests__/store/app-store.test.ts`

## Coverage
- Logger module contract, `__DEV__` vs release gating, masking, Error extraction, and failure safety covered by `__tests__/lib/logger.test.ts`
- Central toast, navigation, sync, and auth store hooks covered by `__tests__/store/app-store.test.ts`, `__tests__/app/_layout.test.tsx`, `__tests__/features/sync/engine.test.ts`, and `__tests__/features/auth/store.test.ts`
- Core user flows covered by `__tests__/app/auth-onboarding.test.tsx`, `__tests__/features/transactions/`, `__tests__/app/budgets.test.tsx`, and `__tests__/app/loans.test.tsx`
