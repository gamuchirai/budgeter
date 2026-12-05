# 0001. Hearth mobile and serverless stack architecture

**Date**: 2026-12-05
**Status**: In Progress

## Summary

Hearth uses a subfolder layout with an Expo Development Build mobile app in `apps/mobile` and a Firebase Cloud Functions backend in `functions/`. Local data lives in SQLite on device for instant reads and under 5 second offline entry, syncing to Firebase Firestore across family members while keeping the Gemini receipt parsing API key strictly on the server. Styling uses NativeWind v4 mapped to the exact visual tokens from the HTML design prototype.

## Requirements

**User stories**:
- As a household member, I want the mobile app to launch cleanly as an Expo Development Build with native camera, local SQLite storage, and NativeWind styling so that every later feature slice builds on a real working binary.
- As a household admin, I want family data stored locally and synced through Firebase with server side receipt parsing so that transactions work offline while API secrets never ship to devices.

**Operational and architectural constraints**:
- Expo `default` TypeScript + Expo Router template stripped of demo screens, configured in `app.config.ts` with `slug: "hearth"`, `scheme: "hearth"`, `ios.bundleIdentifier: "com.hearth.family"`, `android.package: "com.hearth.family"`, and `newArchEnabled: true` (verify native module builds during prebuild).
- Custom development client required (`eas.json` profiles for `development`, `preview`, and `production`); all native modules listed in `## Proposed stack` (including `@react-native-google-signin/google-signin`, `expo-apple-authentication`, `react-native-vision-camera` permission copy, `@react-native-ml-kit/text-recognition`, `expo-sqlite`, and `@react-native-firebase/*`) install during scaffold so the dev binary boots complete.
- Separate `npm` package manifests in `apps/mobile` and `functions/` (no workspace symlinks); mirror the small receipt parse DTO across both folders rather than sharing a workspace package.
- Root `firebase.json` configures `functions/` source and Local Emulator Suite ports (Auth, Firestore, Functions, Storage); `google-services.json` and `GoogleService-Info.plist` are gitignored locally and injected via EAS file secrets.
- Baseline checks pass from day one: `tsc --noEmit` and `expo lint` (`eslint-config-expo`) in `apps/mobile`, plus `tsc --noEmit`, `eslint`, and build in `functions/`.
- Integer minor units (`*_cents`) across SQLite, TypeScript types, and Firestore documents; server side Gemini proxy in `functions/` behind Firebase Auth verification with zero model API keys in `apps/mobile`.

## Decision

**Chosen option**: Option 1: Expo Development Build + Firebase + Local SQLite + NativeWind v4

We will scaffold `apps/mobile` using `npx create-expo-app@latest` (Expo Router TypeScript `default` template, `newArchEnabled: true`, `app.config.ts`, `eas.json`) configured as an Expo Development Build with `@react-native-firebase` (plus native Google/Apple Sign In), `expo-sqlite` + Drizzle ORM (`drizzle.config.ts` with `driver: "expo"` and `babel-plugin-inline-import` for `.sql` migrations), Zustand, NativeWind v4, `react-native-vision-camera` (`takePhoto()`), and `@react-native-ml-kit/text-recognition`, paired with root `firebase.json` and `functions/` running Firebase Cloud Functions v2 on Node.js 22, TypeScript, `zod`, and `@google/genai` (basis: engineer choices from scoping, architecture, and cross check rounds).

## Proposed stack

| Layer | Choice | Reason |
|---|---|---|
| Language | TypeScript (strict mode) | Static typing in both `apps/mobile` and `functions/` with mirrored receipt DTOs and no workspace symlink issues. |
| Mobile Framework | React Native + Expo SDK (`default` template, `expo-dev-client`, `newArchEnabled: true`) + Expo Router (`scheme: "hearth"`) | File based tab and modal navigation with `app.config.ts` and native config plugins. |
| Styling & Effects | NativeWind v4 (Tailwind v3) + `expo-blur` + `expo-linear-gradient` + `react-native-reanimated` | Maps prototype CSS tokens to utility classes while supporting glass nav blur, hero gradients, and smooth animations. |
| Bottom Sheet & Gestures | `@gorhom/bottom-sheet` + `react-native-gesture-handler` (`GestureHandlerRootView` at root) | Smooth draggable Quick Add sheet using explicit theme `style` objects for sheet surfaces. |
| Local Persistence & State | `expo-sqlite` (config plugin) + Drizzle ORM (`drizzle-kit`, `babel-plugin-inline-import`) + Zustand | Bundled `.sql` offline migrations and typed SQLite queries for under 5 second capture plus lightweight UI state. |
| Cloud Database & Sync | Firebase Firestore + custom UUID `client_id` outbox + Local Emulator Suite (`firebase.json`) | Multi device family sync across households with local SQLite as the sole UI read/write source. |
| Auth | `@react-native-firebase/auth` + `@react-native-google-signin/google-signin` + `expo-apple-authentication` | Email OTP, Google, and Apple Sign In with native token persistence baked into the dev client. |
| File Storage | Firebase Cloud Storage (`@react-native-firebase/storage`) | Stores compressed receipt thumbnails scoped by household ID. |
| Camera & Stage 1 OCR | `react-native-vision-camera` (`takePhoto()`) + `@react-native-ml-kit/text-recognition` | Captures crisp receipt photos and extracts bounding box text offline without custom C++ JSI frame processor bridges. |
| Stage 2 Serverless Proxy | Firebase Cloud Functions v2 (Node.js 22 + TypeScript + `firebase-admin` + `zod` + `@google/genai`) | Isolates the Gemini API key on the server, validates JSON with `zod`, and reads `GEMINI_MODEL_PRIMARY` / `GEMINI_MODEL_FALLBACK` from env config. |
| Package, Lint & Build Tooling | Independent `npm` packages + `expo lint` + `tsc --noEmit` + EAS Build (`eas.json`) | Clean Metro resolution, baseline lint/typecheck passing, and cloud iOS plus optional cloud/local Android dev builds from Windows. |
| Observability | Structured Cloud Functions logs + Firebase Crashlytics (added at slice hardening) | Captures proxy errors, 429 rate limits, and native client crashes. |

## Consequences

**Positive**:
- Sub 5 second capture works completely offline with zero network blocking.
- Native `@react-native-firebase`, Sign In, and ML Kit SDKs are baked into the first custom dev build, avoiding mid slice native rebuilds.
- Independent `apps/mobile` and `functions/` folders keep Metro fast and clean on Windows.

**Negative / tradeoffs**:
- Dual schema maintenance: every entity change must stay aligned between local Drizzle SQLite tables and Firestore documents plus security rules.
- Windows local Android builds (`npx expo run:android`) compile C++ via CMake/Ninja (`reanimated`, `gesture-handler`, `vision-camera`) and can hit Windows 260 character `MAX_PATH` limits unless Windows Long Paths are enabled or EAS Build is used.
- iOS development binaries cannot be compiled locally on Windows and require EAS Cloud Build; `@react-native-firebase` (`useFrameworks: "dynamic"`) is first verified on EAS iOS build.
- Serverless Cloud Functions cold starts add 1 to 2 seconds on the first receipt scan after idle periods, and `GEMINI_MODEL_PRIMARY` / `GEMINI_MODEL_FALLBACK` slugs must be verified against active Gemini API models before deploy.

## Follow-up

- [ ] Install the selected Agent Skills once GitHub clone finishes or locally: `npx skills add expo/skills -s expo-dev-client expo-router expo-tailwind-setup building-native-ui -a antigravity -y --copy`, `npx skills add google-gemini/gemini-skills -s gemini-api-dev -a antigravity -y --copy`, and `npx skills add giuseppe-trisciuoglio/developer-kit -s drizzle-orm-patterns -a antigravity -y --copy`
- [x] Connect the official Firebase Marketplace plugin (`antigravity-plugins-official/plugin/firebase`) if you want live Firebase CLI / MCP assistance in Antigravity
- [ ] Run `/audit` right after `/develop stack & architecture` scaffolds `apps/mobile` and `functions/` so root `AGENTS.md` captures lint, formatting, and conventions
- [ ] Author separate specs before building: `0002-data-model-local-sync` and `0003-design-system-ui-foundation`
