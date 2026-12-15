# Verify: native dependency freeze & OTA updates · spec 0014 · updated 2026-12-15
_Steps derived from spec 0014 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._
## UI / manual
- [ ] Open `FamilyHub` in a dev or embedded build → expect `family-hub-version-footer` below `Sign Out` / `UI Showcase` showing `Version 1.0.0 · embedded` with no channel badge when `channel` is null → AC-5
- [ ] Open `FamilyHub` when `Updates.updateId` is `'abcd1234efgh5678'`, `Updates.isEmbeddedLaunch` is `false`, and `Updates.channel` is `'preview'` → expect `Version 1.0.0 · abcd1234` and a neutral `preview` badge → AC-5
- [ ] Inspect `Updates` config in `npx expo config --type public --json` → expect `updates.url` (`https://u.expo.dev/43a0ff6f-7cb2-4110-9f78-dfe1c09aabb8`), `checkAutomatically: "ON_LOAD"`, `fallbackToCacheTimeout: 0`, and `runtimeVersion: { policy: "appVersion" }` → AC-3
- [ ] Trigger `log.error(...)` in `__DEV__ === false` with `email`, `merchant`, `amountCents`, `oobCode`, `uid`, and phone/card strings → expect Crashlytics `log()` capped at 1024 chars with redacted values and `recordError()` preserving sanitized `name`/`code`; trigger in `__DEV__ === true` → expect no Crashlytics calls → AC-4
## Commands
- [ ] `npx expo config --type public --json` → resolves `updates`, `runtimeVersion`, `expo-image-picker` (`microphonePermission: false`), `expo-notifications` (`enableRemoteNotifications: false`), and `@react-native-firebase/crashlytics` → AC-2, AC-3
- [ ] `npm run lint` → exits 0 with zero ESLint errors → AC-6
- [ ] `npm run typecheck` → exits 0 with zero TypeScript errors → AC-6
- [ ] `npx jest` → all 45 suites and 219 tests pass → AC-4, AC-5, AC-6
- [ ] `npx expo-doctor` → verify new packages pass SDK 58 checks and note any pre-existing warnings → AC-1, AC-6
## Acceptance-criteria coverage
- AC-1 covered by `package.json` + `npx expo-doctor` · AC-2 covered by `npx expo config --type public --json` · AC-3 covered by `npx expo config --type public --json` + `eas.json` · AC-4 covered by `firebase.json` + `__tests__/lib/logger.test.ts` · AC-5 covered by `__tests__/app/family-hub.test.tsx` · AC-6 covered by `npm run lint`, `npm run typecheck`, `npx jest`, and `npx expo-doctor`
