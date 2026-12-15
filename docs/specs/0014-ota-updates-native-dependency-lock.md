# 0014. Native dependency freeze and over the air updates

**Date**: 2026-12-15
**Status**: Proposed

## Summary

Hearth freezes all native mobile dependencies into one complete custom binary so you can run one EAS build for iOS and Android and ship future JavaScript, styling, and local database migration changes over the air with `eas update`. This decision installs the remaining native modules needed across upcoming features (`expo-image-picker`, `expo-image-manipulator`, `expo-file-system`, `expo-notifications`, `expo-haptics`, `@react-native-firebase/crashlytics`, and `expo-updates`), removes unused `@react-native-firebase/storage`, configures `app.config.ts` and `eas.json` update channels, wires sanitized release crash reporting in `src/lib/logger.ts`, and shows the running version and update ID in `FamilyHub`.

## Context

Hearth currently installs most of its native stack in `package.json`, including Firebase Auth and Firestore, Google Sign In, Apple Authentication, Vision Camera, ML Kit text recognition, SQLite, Reanimated, and Gesture Handler. However, planned Specs `0012` (receipt OCR and image capture) and `0013` (local bill reminders and details only receipt sync) still depend on four uninstalled native packages (`expo-image-picker`, `expo-image-manipulator`, `expo-file-system`, and `expo-notifications`) plus removing `@react-native-firebase/storage`. On top of those feature packages, `package.json` still lacks `expo-updates`, `@react-native-firebase/crashlytics` (noted in Spec `0001` for production hardening), and `expo-haptics` (for tactile feedback).

Without installing these native modules and configuring `expo-updates` before building, every upcoming feature slice or small visual fix would force another slow EAS cloud native build and binary reinstall on family devices. At the same time, over the air updates carry a strict boundary: `eas update` ships JavaScript, TypeScript, NativeWind styles, bundled assets, and additive Drizzle SQL migrations, whereas adding new native packages, changing `app.config.ts` native plugins or permissions, or bumping the Expo SDK still requires a new native build.

The system must also protect family financial privacy and cold launch speed. Crashlytics error forwarding cannot leak raw email addresses, auth tokens, merchant names, or dollar amounts from release logs, and update checks cannot block app startup offline when a user opens Hearth for under 5 second expense capture.

## Requirements

**User stories**:
- As the builder and maintainer, I want every planned native dependency and config plugin compiled into a single EAS build with `expo-updates` configured so future JavaScript, UI, and SQLite query updates deploy over the air without rebuilding native binaries.
- As a household member, I want Hearth to launch immediately offline without stalling on update downloads and recover automatically if a bad update fails on startup.
- As a maintainer troubleshooting release builds, I want release errors forwarded safely to Firebase Crashlytics without sensitive financial fields, and I want `FamilyHub` to display the running app version and update identifier.

**Acceptance criteria**:
- **AC-1**: `package.json` installs `expo-image-picker`, `expo-image-manipulator`, `expo-file-system`, `expo-notifications`, `expo-updates`, `expo-haptics`, and `@react-native-firebase/crashlytics` (pinned to `^27.2.0` to match `@react-native-firebase/app`, `auth`, and `firestore`, with all Expo packages installed via `npx expo install` for Expo SDK 58 / React Native 0.88) and removes `@react-native-firebase/storage`.
- **AC-2**: `app.config.ts` configures `expo-image-picker` (`photosPermission: 'Allow Hearth to access your photo library to attach receipt images.'`, `cameraPermission: 'Allow Hearth to access your camera to scan receipts.'`, and `microphonePermission: false` so Android does not request unused `RECORD_AUDIO`), `expo-notifications` (`icon: './assets/images/android-icon-monochrome.png'`, `color: '#3B28CC'`, and disabling remote iOS push entitlements using the verified SDK 58 plugin key on install), and `'@react-native-firebase/crashlytics'` inside `plugins` directly after `'@react-native-firebase/auth'` alongside existing `@react-native-firebase/app`, `@react-native-firebase/auth`, and `expo-build-properties` (`useFrameworks: 'dynamic'`), leaving `expo-updates` to Expo autolinking.
- **AC-3**: `app.config.ts` configures `updates: { url: 'https://u.expo.dev/43a0ff6f-7cb2-4110-9f78-dfe1c09aabb8', enabled: true, checkAutomatically: 'ON_LOAD', fallbackToCacheTimeout: 0 }` and `runtimeVersion: { policy: 'appVersion' }` (matching `version: '1.0.0'`, with no `ios.buildNumber` or `android.versionCode` hardcoded in `app.config.ts` so `eas.json` `"appVersionSource": "remote"` and `"autoIncrement": true` increment only native build numbers without altering `version`), while `eas.json` adds `"channel": "development"`, `"channel": "preview"`, and `"channel": "production"` to the `development`, `preview`, and `production` build profiles respectively.
- **AC-4**: `firebase.json` disables RNFB's unredacted unhandled JS crash interceptor (`"react-native": { "crashlytics_is_error_generation_on_js_crash_enabled": false }`), while `src/lib/logger.ts` tightens release scrubbing (`SENSITIVE_KEY_PATTERN` matching `*cents`, `displayName`, `title`, `description`, `lineItems*`, `userId`, and `uid` alongside existing keys, plus email, phone, and card scrubbing on release `message` and `error.message`) and forwards `log.error(...)` calls strictly when `!isDevEnvironment()` (`!__DEV__`) through a `Platform.OS === 'web'` guarded lazy adapter (`src/lib/crashlytics.ts`) using `@react-native-firebase/crashlytics` v27 modular calls (`getCrashlytics()`, `log(crashlytics, safeString)` capped at `1024` chars with `'...[truncated]'`, and `recordError(crashlytics, sanitizedError, jsErrorName)` preserving sanitized `error.name` and `error.code`) inside `try/catch` so development, web, Jest, and uninitialized native environments never fail.
- **AC-5**: A pure metadata helper (`src/features/updates/info.ts`) defines `AppUpdateSummary` (`{ appVersion: string | null; runtimeVersion: string | null; channel: string | null; updateId: string | null; isEmbeddedLaunch: boolean; displayLabel: string }`) reading `Constants.expoConfig?.version ?? Updates.runtimeVersion ?? null` (displaying `'unknown'` when `null` instead of hardcoding `'1.0.0'`) and resolving `displayLabel` as `'embedded'` when `Updates.isEmbeddedLaunch || !Updates.updateId` (otherwise `Updates.updateId.slice(0, 8)`), safely across dev, web, and release builds; `FamilyHub` (`src/app/family-hub.tsx`) renders `testID="family-hub-version-footer"` below `Sign Out` / `UI Showcase` inside the `ready` view using `AppText` (`variant="micro"`, `tone="secondary"`) and `Badge` (`tone="neutral"`) when `channel` is non empty, using `design.md` tokens (`src/theme/tokens.json`) without hardcoded hex values.
- **AC-6**: `jest.setup.ts` mocks `expo-updates` (`updateId: null`, `channel: null`, `runtimeVersion: '1.0.0'`, `isEmbeddedLaunch: true`, `isEnabled: false`), `expo-haptics`, `@react-native-firebase/crashlytics` (modular `getCrashlytics`, `log`, `recordError`, `setCrashlyticsCollectionEnabled`, `crash`), `expo-notifications`, `expo-image-picker`, `expo-image-manipulator`, and `expo-file-system` (plus `expo-file-system/legacy` surface) cleanly, and `npm run lint`, `npm run typecheck`, `npx jest`, and `npx expo-doctor` pass with zero errors after all dependencies and config edits land.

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

## Decision

**Chosen option**: Option 1: Consolidate all planned native packages with `appVersion` runtime policy and background `ON_LOAD` updates

We will install `expo-image-picker`, `expo-image-manipulator`, `expo-file-system`, `expo-notifications`, `expo-updates`, `expo-haptics`, and `@react-native-firebase/crashlytics`, remove `@react-native-firebase/storage`, configure `app.config.ts` with `runtimeVersion: { policy: 'appVersion' }`, `fallbackToCacheTimeout: 0`, and all required config plugins, add channels to all `eas.json` build profiles, forward sanitized release errors to Crashlytics in `src/lib/logger.ts`, and render version plus update ID in `FamilyHub` (basis: `AGENTS.md`, `docs/specs/0012-receipt-ocr-parser-proxy/index.md`, `docs/specs/0013-receipt-details-sync-bill-reminders.md`, Expo SDK 58 documentation, React Native Firebase documentation).

**Implementation skills**: `expo-dev-client` (`expo/skills`, `.agents/skills/expo-dev-client/`) · `expo-router` (`expo/skills`, `.agents/skills/expo-router/`) · `expo-design-system` (`expo/skills`, `.agents/skills/expo-design-system/`) · `styling-nativewind-v4-expo` (`tristanmanchester/agent-skills`, `.agents/skills/styling-nativewind-v4-expo/`)

## Rationale

`app.config.ts` dynamically inspects environment variables, `.firebaserc`, and `google-services.json` via `resolveAuthLinkHost()` to populate Android `intentFilters` and iOS `associatedDomains`. Because dynamic config values can vary between local developer machines and EAS build servers, `{ policy: 'appVersion' }` is safer and easier to reason about than `{ policy: 'fingerprint' }`: keeping `version: '1.0.0'` unchanged across JavaScript, NativeWind, and additive Drizzle migration changes lets `eas update` target your existing native binary reliably, while bumping `version` (`1.0.1` or `1.1.0`) whenever native dependencies change cleanly isolates new native builds.

Setting `checkAutomatically: 'ON_LOAD'` with `fallbackToCacheTimeout: 0` honors Hearth's offline first architecture and under 5 second expense capture goal from Spec `0001`: the app boots immediately from the cached bundle, checks for updates quietly in the background, applies them on the next launch, and relies on `expo-updates` automatic rollback if a new bundle crashes before rendering. Adding `"channel"` to `development`, `preview`, and `production` in `eas.json` lets you iterate with Metro during daily coding while also allowing `eas update` testing on a dev client whenever needed.

Including `@react-native-firebase/crashlytics` and `expo-haptics` now closes the remaining native module gaps from Specs `0001`, `0012`, and `0013`, while removing `@react-native-firebase/storage` aligns with Spec `0013`'s privacy boundary before compiling the binary. Routing Crashlytics error forwarding through `src/lib/logger.ts` only when `!__DEV__` reuses Spec `0009`'s existing `SENSITIVE_KEY_PATTERN` and URL query redaction so personal financial data never reaches Firebase Crashlytics.

## Feature design

**Data model sketch**:

No SQLite tables or Firestore collections are added or altered. Local Drizzle `.sql` migrations bundled via `babel-plugin-inline-import` continue shipping inside the JavaScript bundle during `eas update`, provided migrations remain additive (new nullable columns or new tables) so any binary still running the prior JavaScript bundle on the same `runtimeVersion` never breaks mid rollout.

**Package manifest and config surface**:

| File | Change | Purpose & details |
|---|---|---|
| `package.json` | Add 7 packages, remove 1 | Install via `npx expo install`: `expo-image-picker`, `expo-image-manipulator`, `expo-file-system`, `expo-notifications`, `expo-updates`, `expo-haptics`, and `@react-native-firebase/crashlytics@^27.2.0`; uninstall `@react-native-firebase/storage` |
| `app.config.ts` | Add `updates`, `runtimeVersion`, and plugins | `updates: { url: 'https://u.expo.dev/43a0ff6f-7cb2-4110-9f78-dfe1c09aabb8', enabled: true, checkAutomatically: 'ON_LOAD', fallbackToCacheTimeout: 0 }`; `runtimeVersion: { policy: 'appVersion' }` (no `ios.buildNumber` or `android.versionCode` fields); plugins for `expo-image-picker` (`photosPermission: 'Allow Hearth to access your photo library to attach receipt images.'`, `cameraPermission: 'Allow Hearth to access your camera to scan receipts.'`, `microphonePermission: false`), `expo-notifications` (`icon: './assets/images/android-icon-monochrome.png'`, `color: '#3B28CC'`, remote push disabled via verified SDK 58 option), and `'@react-native-firebase/crashlytics'` directly after `'@react-native-firebase/auth'` |
| `eas.json` | Add `channel` per profile | Keep `"appVersionSource": "remote"` and `"production": { "autoIncrement": true }` (native build numbers only); add `"channel": "development"`, `"channel": "preview"`, and `"channel": "production"` |
| `firebase.json` | Disable raw JS crash auto capture | Add `"react-native": { "crashlytics_is_error_generation_on_js_crash_enabled": false }` so native crashes report automatically while JS errors report only through sanitized `src/lib/logger.ts` |
| `src/lib/crashlytics.ts` | Safe modular release error adapter | `Platform.OS === 'web'` check + lazy `require('@react-native-firebase/crashlytics')` inside `try/catch`; calls `getCrashlytics()`, `log(crashlytics, text)` capped at `1024` chars (`'...[truncated]'`), and `recordError(crashlytics, sanitizedError, jsErrorName)` |
| `src/lib/logger.ts` | Expand scrubbing and hook Crashlytics | Expand `SENSITIVE_KEY_PATTERN` (`cents$`, `displayname`, `title`, `description`, `lineitems`, `userid`, `uid`), scrub emails/phones/cards in release strings, and call `reportSanitizedErrorToCrashlytics()` only when `!isDev && kind === 'error'` |
| `src/features/updates/info.ts` | Pure `AppUpdateSummary` reader | Exports `getAppUpdateSummary(): AppUpdateSummary` reading `Constants.expoConfig?.version ?? Updates.runtimeVersion ?? null` and `Updates.isEmbeddedLaunch || !Updates.updateId ? 'embedded' : Updates.updateId.slice(0, 8)` synchronously inside `try/catch` |
| `src/app/family-hub.tsx` | Render `family-hub-version-footer` | Centered `AppText` (`variant="micro"`, `tone="secondary"`) + `Badge` (`tone="neutral"`) when `channel` is non empty, rendered below `Sign Out` / `UI Showcase` in `ready` view |
| `jest.setup.ts` | Add Jest module mocks | Mocks `expo-updates`, `expo-haptics`, modular `@react-native-firebase/crashlytics`, `expo-notifications`, `expo-image-picker`, `expo-image-manipulator`, and `expo-file-system` (including legacy methods) |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Configure EAS Update endpoint | `updates.url` | Derived from `extra.eas.projectId` (`43a0ff6f-7cb2-4110-9f78-dfe1c09aabb8`) in `app.config.ts` |
| Determine update compatibility | `runtimeVersion` | `{ policy: 'appVersion' }` reading `version` (`'1.0.0'`) in `app.config.ts` |
| Determine target update channel | `channel` | `eas.json` profile `"channel"` embedded at `eas build` time, read at runtime from `Updates.channel` |
| Sanitize Crashlytics error payload | `safeMessage`, `sanitizedPayload` | Produced by `redactUrlsInString()` and `buildPayload()` in `src/lib/logger.ts` (`SENSITIVE_KEY_PATTERN` masking when `!isDev`) before calling `src/lib/crashlytics.ts` |
| Display version and update ID in `FamilyHub` | `appVersion`, `displayLabel`, `channel` | Read via `Constants.expoConfig?.version ?? Updates.runtimeVersion ?? null` (display `'unknown'` if `null`) and `Updates.isEmbeddedLaunch \|\| !Updates.updateId ? 'embedded' : Updates.updateId.slice(0, 8)` inside `getAppUpdateSummary()` |

**Key invariants**:
- Every native dependency or `app.config.ts` native plugin/permission edit triggers a `version` bump in `app.config.ts` and a new `eas build` before publishing updates on that new native baseline; `eas.json` `"autoIncrement": true` must increment native build numbers only, never `version`.
- `eas update` is used only for JavaScript, TypeScript, NativeWind styling, bundled JS assets, and additive Drizzle SQLite migrations covered by automated migration tests before publish (because `src/app/_layout.tsx` catches DB init errors into `db_error` rather than triggering `expo-updates` startup rollback).
- Running `eas update` for `preview` or `production` must use clean production EAS Environments (never bundling local `.env` `EXPO_PUBLIC_USE_FIREBASE_EMULATOR=true` flags into release OTA bundles).
- `src/lib/logger.ts` never forwards `action`, `feedback`, `state`, `debug`, or `warn` events to Crashlytics, and never forwards unredacted `Error` objects or unsanitized metadata; `firebase.json` sets `"crashlytics_is_error_generation_on_js_crash_enabled": false` so JS errors only leave the device after `SENSITIVE_KEY_PATTERN` and string scrubbing run.
- `expo-updates` uses `fallbackToCacheTimeout: 0` so offline or slow launches never stall waiting for network manifests.
- `expo-image-picker` explicitly sets `microphonePermission: false` and `expo-notifications` explicitly disables remote iOS push entitlements so unused Android audio and iOS APNs entitlements stay out of the binary.

**Security model**:
- **PII protection in crash reports**: Expanded `SENSITIVE_KEY_PATTERN` (`/email|token|idtoken|oobcode|invitecode|password|secret|authorization|note|merchant|cents$|displayname|title|description|lineitems|userid|uid/i`), `redactUrlsInString()`, and release string scrubbing for emails, phones, and cards run in `src/lib/logger.ts` before Crashlytics receives any string, paired with `"crashlytics_is_error_generation_on_js_crash_enabled": false` in `firebase.json`.
- **No secret keys in binary**: `updates.url` is a public EAS Update project endpoint; update signing or private credentials are not embedded in client code.
- **Minimal OS permissions**: Disabling microphone permission on `expo-image-picker` and remote push entitlements on `expo-notifications` adheres to least privilege on both iOS and Android.

**Configuration required**:
- `app.config.ts`: `updates`, `runtimeVersion`, and plugins for `expo-image-picker`, `expo-notifications`, and `@react-native-firebase/crashlytics`.
- `eas.json`: `"channel"` added to `development`, `preview`, and `production`.
- `firebase.json`: `"react-native": { "crashlytics_is_error_generation_on_js_crash_enabled": false }` (leaving `crashlytics_debug_enabled` unset so release builds collect native crashes and dev stays quiet).
- `google-services.json` and `GoogleService-Info.plist`: Already referenced in `app.config.ts` (needed locally or via EAS file secrets during `eas build` for Firebase Auth, Firestore, and Crashlytics).

**Critical test scenarios**:
- Config & dependency validation: `npx expo config --type public` resolves `updates.url`, `runtimeVersion`, and all plugins cleanly, `npx expo-doctor` passes, and `@react-native-firebase/storage` is absent from `package.json` and `package-lock.json`, verifies **AC-1**, **AC-2**, **AC-3**, **AC-6**.
- Sanitized release Crashlytics forwarding: Unit test in `__tests__/lib/logger.test.ts` confirms `log.error()` in `!__DEV__` invokes Crashlytics with masked `email`/`merchant`/`amountCents`/`oobCode` values, never invokes Crashlytics in `__DEV__`, and never throws if Crashlytics throws, verifies **AC-4**.
- `FamilyHub` version and update display: RNTL test confirms `FamilyHub` renders `Version 1.0.0` with `'embedded'` fallback when `Updates.updateId` is `null` and renders the shortened update ID when present, verifies **AC-5**, **AC-6**.
- Test suite & static checks: `npm run lint`, `npm run typecheck`, and `npx jest` pass with all new Jest module mocks in `jest.setup.ts`, verifies **AC-6**.

## Build plan

Ordered as vertical Tracer Bullet slices from dependencies and native build config through Crashlytics error forwarding, `FamilyHub` version readout, and full validation before running your single EAS build:

1. **Install consolidated native dependencies, remove unused Storage, and update native build configs + Jest mocks**: Run `npx expo install expo-image-picker expo-image-manipulator expo-file-system expo-notifications expo-updates expo-haptics @react-native-firebase/crashlytics@^27.2.0` and `npm uninstall @react-native-firebase/storage`; configure `updates`, `runtimeVersion: { policy: 'appVersion' }`, and `expo-image-picker`, `expo-notifications`, and `@react-native-firebase/crashlytics` plugins in `app.config.ts`; add `"channel"` to `development`, `preview`, and `production` in `eas.json`; disable raw JS crash interception in `firebase.json`; add safe module mocks (including modular Crashlytics and `expo-file-system/legacy`) to `jest.setup.ts`, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-6**.
2. **Wire sanitized release only Crashlytics forwarding in `src/lib/logger.ts`**: Create `src/lib/crashlytics.ts` wrapping modular `@react-native-firebase/crashlytics` inside a `Platform.OS === 'web'` and `try/catch` lazy `require` guard with a `1024` char log cap, expand `SENSITIVE_KEY_PATTERN` and release message/error string scrubbing in `src/lib/logger.ts`, wire `!isDev && kind === 'error'` forwarding preserving sanitized `error.name`/`error.code`, and add Jest unit tests covering release redaction, dev suppression, and adapter failure safety, satisfies **AC-4**, **AC-6**.
3. **Add `FamilyHub` version and update ID readout and run pre build checks**: Create `src/features/updates/info.ts` (`AppUpdateSummary` and `getAppUpdateSummary()`), render `testID="family-hub-version-footer"` in `src/app/family-hub.tsx` using `design.md` tokens, add RNTL unit coverage, and run `npm run lint`, `npm run typecheck`, `npx jest`, and `npx expo-doctor` so the project is verified and ready for your single EAS build, satisfies **AC-5**, **AC-6**.

## Consequences

**Positive**:
- Locks down the full native binary surface for Specs `0001`, `0012`, `0013`, Crashlytics, haptics, and OTA updates in one pass so future JS, UI, and SQLite migration updates ship via `eas update` without rebuilding.
- Keeps cold starts fast and offline safe (`fallbackToCacheTimeout: 0`) with automatic rollback if a bad JS bundle crashes on startup.
- Prevents financial PII leaks in Crashlytics by reusing `src/lib/logger.ts` redaction before anything leaves the device.

**Negative / tradeoffs**:
- Adding `@react-native-firebase/crashlytics`, `expo-updates`, `expo-notifications`, and image packages increases binary size and iOS/Android native compile time on that one EAS build.
- Because `runtimeVersion` uses `{ policy: 'appVersion' }`, you must remember to bump `version` in `app.config.ts` whenever you intentionally add or upgrade a native dependency in the future.
- Setting `enableRemoteNotifications: false` on `expo-notifications` keeps the binary lean for Spec `0013`, meaning adding server push notifications (FCM/APNs) in a future slice would require a new native build.

**Neutral**:
- `Spec 0012` step 1 (installing `expo-image-*` and `expo-file-system`) and `Spec 0013` step 1 (installing `expo-notifications` and removing `@react-native-firebase/storage` from `package.json`) become already satisfied once `/develop` completes this spec (`Spec 0013` still removes `emulators.storage` from `firebase.json` when built).
- `eas build` and `eas update` commands remain manual release steps run by you with your EAS account credentials.

## Follow-up

- [ ] After `/develop` finishes this spec, run your EAS builds once (`eas build --platform android --profile development` and `eas build --platform all --profile preview` or `production`), then ship future JS/UI updates with `eas update --channel <profile>`.
- [ ] Optional Agent Skills and MCP server deferred during design: consider adding the Expo MCP Server (`antigravity-plugins-partners/plugin/expo`) or searching for Agent Skills covering `expo-updates`, `expo-notifications`, `expo-image-picker`, `expo-image-manipulator`, `expo-file-system`, `expo-haptics`, and `@react-native-firebase/crashlytics` later if you want live EAS build tools or framework specific skill conventions during implementation.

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
