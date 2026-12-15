# 0014. Native dependency freeze and over the air updates — Rationale

## Context

Hearth currently installs most of its native stack in `package.json`, including Firebase Auth and Firestore, Google Sign In, Apple Authentication, Vision Camera, ML Kit text recognition, SQLite, Reanimated, and Gesture Handler. However, planned Specs `0012` (receipt OCR and image capture) and `0013` (local bill reminders and details only receipt sync) still depend on four uninstalled native packages (`expo-image-picker`, `expo-image-manipulator`, `expo-file-system`, and `expo-notifications`) plus removing `@react-native-firebase/storage`. On top of those feature packages, `package.json` still lacks `expo-updates`, `@react-native-firebase/crashlytics` (noted in Spec `0001` for production hardening), and `expo-haptics` (for tactile feedback).

Without installing these native modules and configuring `expo-updates` before building, every upcoming feature slice or small visual fix would force another slow EAS cloud native build and binary reinstall on family devices. At the same time, over the air updates carry a strict boundary: `eas update` ships JavaScript, TypeScript, NativeWind styles, bundled assets, and additive Drizzle SQL migrations, whereas adding new native packages, changing `app.config.ts` native plugins or permissions, or bumping the Expo SDK still requires a new native build.

The system must also protect family financial privacy and cold launch speed. Crashlytics error forwarding cannot leak raw email addresses, auth tokens, merchant names, or dollar amounts from release logs, and update checks cannot block app startup offline when a user opens Hearth for under 5 second expense capture.

## Options considered

### Option 1: Consolidate all planned native packages with `appVersion` runtime policy and background `ON_LOAD` updates

Install all remaining native packages from Specs `0012` and `0013` plus `expo-updates`, `@react-native-firebase/crashlytics`, and `expo-haptics` now, remove `@react-native-firebase/storage`, configure `runtimeVersion: { policy: 'appVersion' }` with `checkAutomatically: 'ON_LOAD'` and `fallbackToCacheTimeout: 0`, add channels to all three `eas.json` profiles, forward sanitized release errors in `src/lib/logger.ts`, and display version and update metadata in `FamilyHub` (basis: `AGENTS.md`, Expo SDK 58 official documentation, React Native Firebase documentation).

**Pros**:
- Predictable `runtimeVersion` tied directly to `app.config.ts` `version` (`1.0.0`), unaffected by dynamic environment helpers like `resolveAuthLinkHost()`.
- Zero cold start delay offline because `fallbackToCacheTimeout: 0` downloads updates in the background and applies them on the next launch.
- Captures all planned native capabilities (camera, photo picker, manipulation, file system, local notifications, haptics, crash reporting, and OTA updates) in a single EAS build.

**Cons**:
- Requires manually bumping `version` in `app.config.ts` whenever a future change modifies native dependencies or plugins so old binaries do not pull incompatible JavaScript.
- Slightly increases native binary size and first build duration compared to deferring Crashlytics or haptics.

### Option 2: Use `fingerprint` `runtimeVersion` policy with blocking launch update checks

Use `{ policy: 'fingerprint' }` in `app.config.ts` and `fallbackToCacheTimeout: 3000` so EAS automatically hashes native files into `runtimeVersion` and waits up to 3 seconds on the splash screen to apply new updates immediately (basis: Expo SDK 58 official documentation).

**Pros**:
- Prevents human error from shipping a JavaScript update to a binary missing a newly added native module, because any native change alters the fingerprint hash.
- Users get newly published JavaScript fixes on their very first launch after publish when on a fast network.

**Cons**:
- Dynamic `app.config.ts` evaluation (`resolveAuthLinkHost()` reading `.firebaserc` or `google-services.json` or env vars) and local file differences can shift the computed fingerprint across machines or CI runs and accidentally block `eas update` delivery.
- Waiting up to 3000ms on launch slows cold starts on poor mobile connections and works against Hearth's under 5 second expense capture goal.

### Option 3: Minimal dependency install without `expo-updates` or Crashlytics

Install only `expo-image-picker`, `expo-image-manipulator`, `expo-file-system`, and `expo-notifications`, skip `expo-updates`, `@react-native-firebase/crashlytics`, and `expo-haptics`, and rely on full `eas build` runs for future updates.

**Pros**:
- Smallest configuration surface with no update channels or Crashlytics error forwarding to maintain.

**Cons**:
- Fails your core goal: every JavaScript bug fix, UI adjustment, or new screen in `preview` or `production` builds would require running a full EAS cloud native build and reinstalling binaries on every family phone.

## Rationale

`app.config.ts` dynamically inspects environment variables, `.firebaserc`, and `google-services.json` via `resolveAuthLinkHost()` to populate Android `intentFilters` and iOS `associatedDomains`. Because dynamic config values can vary between local developer machines and EAS build servers, `{ policy: 'appVersion' }` is safer and easier to reason about than `{ policy: 'fingerprint' }`: keeping `version: '1.0.0'` unchanged across JavaScript, NativeWind, and additive Drizzle migration changes lets `eas update` target your existing native binary reliably, while bumping `version` (`1.0.1` or `1.1.0`) whenever native dependencies change cleanly isolates new native builds.

Setting `checkAutomatically: 'ON_LOAD'` with `fallbackToCacheTimeout: 0` honors Hearth's offline first architecture and under 5 second expense capture goal from Spec `0001`: the app boots immediately from the cached bundle, checks for updates quietly in the background, applies them on the next launch, and relies on `expo-updates` automatic rollback if a new bundle crashes before rendering. Adding `"channel"` to `development`, `preview`, and `production` in `eas.json` lets you iterate with Metro during daily coding while also allowing `eas update` testing on a dev client whenever needed.

Including `@react-native-firebase/crashlytics` and `expo-haptics` now closes the remaining native module gaps from Specs `0001`, `0012`, and `0013`, while removing `@react-native-firebase/storage` aligns with Spec `0013`'s privacy boundary before compiling the binary. Routing Crashlytics error forwarding through `src/lib/logger.ts` only when `!__DEV__` reuses Spec `0009`'s existing `SENSITIVE_KEY_PATTERN` and URL query redaction so personal financial data never reaches Firebase Crashlytics.

## References

**Project sources**:
- `AGENTS.md`: Stack, Expo Development Build target, and TypeScript rules.
- `package.json`, `app.config.ts`, `eas.json`: Current dependencies, dynamic config plugins, EAS project ID (`43a0ff6f-7cb2-4110-9f78-dfe1c09aabb8`), and build profiles.
- `docs/specs/0001-stack-architecture/index.md`: Initial custom dev client stack and Crashlytics hardening note.
- `docs/specs/0009-user-action-logger/index.md` and `src/lib/logger.ts`: Centralized logging and release PII masking rules.
- `docs/specs/0012-receipt-ocr-parser-proxy/index.md`: Receipt capture dependencies (`expo-image-picker`, `expo-image-manipulator`, `expo-file-system`).
- `docs/specs/0013-receipt-details-sync-bill-reminders.md`: Local notifications (`expo-notifications`) and `@react-native-firebase/storage` removal.

**Practices & standards**:
- Expo SDK 58 `expo-updates` runtime version (`appVersion` vs `fingerprint`), `eas.json` `channel`, and `expo-image-picker` / `expo-notifications` config plugin conventions.
- React Native Firebase Crashlytics Expo config plugin (`useFrameworks`) and release collection defaults.

**Links**:
- React Native Firebase documentation: https://rnfirebase.io
- Expo SDK 58 documentation on `docs.expo.dev` consulted via search summary (direct page URLs were masked behind search redirects).
