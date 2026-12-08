# 0009. Rationale: Centralized user action and feedback logger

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

## Rationale

Hearth runs a custom EAS Development Build where avoiding unnecessary packages keeps native builds clean and adheres to the project's pure function and `strict: true` TypeScript rules. Because the immediate pain is tracing user actions and feedback in Android Expo and `adb logcat` terminals without leaking personal or financial fields in `preview` or `production` builds, a dedicated module with `__DEV__` level gating and release masking solves the full problem with zero runtime dependencies. Wiring central hooks (`useAppStore.showToast`, `RootLayout`, `useSyncStore`) alongside the core user flows gives immediate end to end visibility while keeping the rollout incremental and easy to maintain.
