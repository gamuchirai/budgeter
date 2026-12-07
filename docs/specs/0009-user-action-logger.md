# 0009. Centralized user action and feedback logger

**Date**: 2026-12-07
**Status**: Accepted

## Summary

Hearth will add a single console logger module in `src/lib/logger.ts` that records every user action, visible UI feedback (toasts, inline errors, recovery prompts), route or auth change, and background sync timing in a consistent format. In development builds it prints full context to your Expo terminal and Android logcat, while release builds emit warnings and errors only with personal and financial fields masked automatically. Every feature file uses a scoped logger from this module instead of calling `console` directly.

## Context

Across the mobile codebase (`103` source files in `src/` and `functions/src/`), there are currently zero `console` or logger calls. Expected failures across SQLite, Firebase Auth, Cloud Functions, and Firestore sync return typed `Result` error values and render inside screens, banners, or toasts rather than throwing uncaught exceptions. While this keeps the UI resilient, engineers running an Android EAS build connected to Metro (`npx expo start`) or `adb logcat` cannot see a clear trace of what the user tapped, what feedback the app showed, or which state transition led to an error.

Without a shared logging standard, developers add ad hoc `console.log` statements during debugging. Unstructured calls create three operational problems on mobile: inconsistent tags that are hard to filter in `adb logcat`, accidental leakage of sensitive data (email addresses, magic link `oobCode` tokens, invite codes, transaction notes, and amounts) into device logs in release builds, and the risk of a logging helper throwing on circular objects or unserializable native errors during a user flow.

## Options considered

### Option 1: Zero dependency `src/lib/logger.ts` standard with ESLint enforcement and core flow rollout

Build a small, typed console logger in `src/lib/logger.ts` using `createLogger(scope)`, wire it into central feedback and navigation hooks (`useAppStore.showToast`, `RootLayout`, `useSyncStore`) plus core user flows (auth, onboarding, quick add, budgets, loans), and enforce it across `src/` with an ESLint `no-console` rule.

**Pros**:
- Requires zero new npm packages or EAS native dev client rebuilds.
- Guarantees every toast, auth transition, route change, and core user flow emits consistent, filterable `[Hearth][scope][kind]` lines immediately.
- Enforces the rule automatically via ESLint (`no-console`) while keeping the initial diff focused on user facing flows.

**Cons**:
- Lower priority or future modules (such as untouched repositories) remain silent until wired incrementally.
- Lacks built in log file rotation or remote crash upload if offline log persistence is wanted later.

### Option 2: Zero dependency `src/lib/logger.ts` standard with full codebase migration upfront

Build the same `src/lib/logger.ts` module and wire every screen, sheet, store, repository, and utility across all existing files in one single pull request alongside ESLint `no-console`.

**Pros**:
- Achieves 100% coverage across every module immediately with zero migration backlog.
- Eliminates any temporary gap between core flows and background helper modules.

**Cons**:
- Touches dozens of unrelated files across Slices 1 through 4 at once, increasing review size and merge conflict risk.
- Adds logging noise in low level repositories that may drown out user action and feedback traces during debugging.

### Option 3: Third party `react-native-logs` wrapper with review only enforcement

Install `react-native-logs` for transport abstraction and publish a coding convention asking contributors to import the wrapper rather than calling `console.*`, without adding an ESLint rule.

**Pros**:
- Provides prebuilt transport plugins if logs later need to route to files or remote collectors.
- Avoids writing custom level filtering and formatting utilities.

**Cons**:
- Adds a third party dependency for console formatting that a small pure TypeScript module already covers under strict mode.
- Relying on code review instead of ESLint lets raw `console.log` calls slip back in, bypassing release build masking.

## Decision

**Chosen option**: Option 1: Zero dependency logger standard with ESLint enforcement and core flow rollout

We will standardize all mobile logging on a zero dependency TypeScript module at `src/lib/logger.ts` exposing `createLogger(scope)`, enforced via ESLint `no-console` across `src/`, and rolled out across central UI feedback hooks and core user flows first.

## Rationale

Hearth runs a custom EAS Development Build where avoiding unnecessary packages keeps native builds clean and adheres to the project's pure function and `strict: true` TypeScript rules. Because the immediate pain is tracing user actions and feedback in Android Expo and `adb logcat` terminals without leaking personal or financial fields in `preview` or `production` builds, a dedicated module with `__DEV__` level gating and release masking solves the full problem with zero runtime dependencies. Wiring central hooks (`useAppStore.showToast`, `RootLayout`, `useSyncStore`) alongside the core user flows gives immediate end to end visibility while keeping the rollout incremental and easy to maintain.

## Standard definition

**Log entry contract and runtime behavior (`src/lib/logger.ts`)**:
- **Output format**: Single compact console line prefixed as `[Hearth][<scope>][<kind>] <message>` followed by an optional sanitized metadata object when present (for example `[Hearth][auth][action] Send magic link pressed { email: "alex@example.com" }`).
- **Event kinds and methods on `ScopedLogger` (`createLogger(scope)`)**:
  - `action(message, meta?)`: User initiated interactions (button presses, form submissions, modal or sheet opens, deep link arrivals). Emits via `console.info` in `__DEV__`.
  - `feedback(message, meta?)`: Visible feedback shown to the user (toasts, inline field or banner errors, success states, recovery prompts). Emits via `console.info` in `__DEV__` (or `console.warn` when `meta.level === 'warn'` or error feedback is displayed).
  - `state(message, meta?)`: Navigation route changes, auth state machine transitions, and sync status changes. Emits via `console.info` in `__DEV__`.
  - `debug(message, meta?)`: Low level background details (sync pull or flush cycles, SQLite query timings in milliseconds). Emits via `console.debug` in `__DEV__`.
  - `warn(message, meta?)`: Recoverable anomalies and non fatal failures (rate limit hits, offline fallbacks, invalid user input). Emits via `console.warn` in both `__DEV__` and release builds.
  - `error(message, error?, meta?)`: Unexpected exceptions, bootstrap failures, storage failures, and uncaught rejections. Emits via `console.error` in both `__DEV__` and release builds.
- **Environment gating**: When `__DEV__` is `true`, all levels (`action`, `feedback`, `state`, `debug`, `warn`, `error`) print with unmasked metadata so debugging in Metro and React Native DevTools is frictionless. When `__DEV__` is `false` (release builds such as EAS `preview` and `production`), `action`, `feedback`, `state`, and `debug` are no ops, while `warn` and `error` still emit with automatic field masking.
- **Release build masking (`!__DEV__`)**: Recursively sanitize metadata objects and URLs before logging:
  - Keys matching `/email|token|idtoken|oobcode|invitecode|password|secret|authorization|note|merchant|amountcents|amount_cents/i` (case insensitive) have their values replaced with `"[REDACTED]"` (or masked email prefix when helpful, never raw value).
  - String values containing URLs (`http://`, `https://`, `hearth://`, `exp+hearth://`) strip query parameter values (preserving keys such as `?oobCode=[REDACTED]`).
- **Failure safety (never throw)**: Wrap serialization and `console.*` dispatch in a safe guard that handles `Error` instances (extracting `name`, `message`, `code`, and `stack` in `__DEV__`), tracks visited object references in a `WeakSet` to replace circular references with `"[Circular]"`, caps recursion depth (for example depth `4`), and catches any unexpected formatter error so logging never crashes a user flow.
- **Centralized vs explicit hook points**:
  - Central automatic hooks: `useAppStore.showToast` (logs every toast message), `RootLayout` route segment and `authStatus` transitions, and `useSyncStore.setSyncStatus` transitions.
  - Explicit feature sites: user actions and inline/sheet error feedback across `src/app/(auth)/sign-in.tsx`, `src/app/auth/link.tsx`, `src/app/join/[code].tsx`, `src/app/(onboarding)/index.tsx`, `src/features/auth/store.ts`, `src/features/transactions/` (`QuickAddSheet`, `TransactionDetailSheet`), `src/features/budgets/`, `src/features/loans/`, and SQLite/sync timing paths in `src/features/sync/engine.ts` and `src/db/client.ts`.

**Canonical pattern**:
```ts
import { createLogger } from '@/lib/logger';

const log = createLogger('auth');

export async function handleSendMagicLink(email: string) {
  log.action('Send magic link pressed', { email });

  const res = await sendMagicLink(email);
  if (!res.ok) {
    log.warn('Magic link request failed', { code: res.error.code });
    log.feedback('Showing magic link error', { message: res.error.message });
    return;
  }

  log.feedback('Magic link waiting view shown', { email: res.value.email });
}
```

**Replaces**:
- Direct `console.log`, `console.info`, `console.debug`, `console.warn`, and `console.error` calls anywhere outside `src/lib/logger.ts`.
- Silent `Result` failures or UI toast triggers that emit no terminal trace during development.

**Enforcement**:
Configured in `eslint.config.js` via ESLint's `no-console` rule (`"no-console": "error"` on `src/**`), with an explicit override allowing `console` inside `src/lib/logger.ts` and `__tests__/**`. TypeScript `strict: true` enforces valid `LogScope` values and structured `LogMetadata` inputs at compile time.

**Rollout**:
1. Create `src/lib/logger.ts` with unit tests covering `__DEV__` vs release gating, circular reference safety, `Error` extraction, URL query masking, and sensitive field masking, plus update `eslint.config.js`.
2. Wire central feedback and state transitions (`useAppStore.showToast`, `RootLayout`, `useSyncStore`, `useAuthStore`).
3. Wire core user flows (`(auth)/sign-in`, `auth/link`, `join/[code]`, `(onboarding)`, `QuickAddSheet`, `TransactionDetailSheet`, `Budgets`, `Loans`, and `sync/engine` / `db/client` timings).
4. Enforce on all new code going forward; remaining lower level helper files adopt `createLogger` as they are touched.

**Exceptions**:
- `src/lib/logger.ts` is the sole runtime file in `src/` permitted to call `console.*`.
- `functions/` (Firebase Cloud Functions v2 on Node.js 22) is excluded and continues to use server side Cloud Functions logging.
- Jest test files (`__tests__/**`) are exempt from `no-console` when spying on or asserting console output.

## Consequences

**Positive**:
- Every user tap, form submission, toast, error message, auth transition, and sync timing becomes immediately visible and filterable in `npx expo start` and `adb logcat`.
- Sensitive user PII and financial records are automatically masked in `preview` and `production` builds while staying easy to read in `__DEV__`.
- Zero new native dependencies means no EAS dev client rebuild is needed to adopt this standard.

**Negative / tradeoffs**:
- Console only output does not persist logs across app crashes when disconnected from USB or Metro; investigating post crash issues in production later will still require a crash reporting or ring buffer follow up.
- Adding explicit `log.action` and `log.feedback` calls to UI handlers adds a small amount of boilerplate to screen and sheet components.

**Neutral**:
- Existing ESLint checks (`npm run lint`) will fail on any future raw `console.*` call in `src/` outside `src/lib/logger.ts`.

## Follow-up

- [ ] After `src/lib/logger.ts` is implemented, capture the `createLogger` standard in root `AGENTS.md` (via `/sync`) so future features follow it automatically.
- [ ] Verify filtered log visibility in both `npx expo start --dev-client` and `adb logcat *:S ReactNative:V ReactNativeJS:V` on an Android EAS build after wiring the core flows.
