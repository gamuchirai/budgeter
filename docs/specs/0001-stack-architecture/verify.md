# Verify: stack & architecture · spec 0001 · updated 2026-12-05
_Steps derived from spec 0001 requirements. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [x] Place `google-services.json` in the repo root (or configure `GOOGLE_SERVICES_JSON` EAS file secret), then build and boot the Expo Development Client (`development` profile in `eas.json`) and confirm the Hearth boot screen renders with NativeWind styles → REQ-1, REQ-2
- [x] Confirm `apps/mobile/src/types/receipt.ts` and `functions/src/types/receipt.ts` remain independent mirrored DTOs using integer `*_cents` minor units with zero workspace symlinks and zero model API keys in `apps/mobile` → REQ-3, REQ-6

## Commands
- [x] `npm run typecheck && npm run lint` → exits 0 with zero TypeScript or ESLint errors → REQ-5
- [x] `npx expo config --type public` → resolves `slug: "hearth"`, `scheme: "hearth"`, `android.package: "com.hearth.family"`, and all native config plugins → REQ-1, REQ-2
- [x] `npx expo export --platform android --output-dir .expo-export-check` → Metro bundles `expo-router/entry.js` cleanly with NativeWind v4 and Babel inline `.sql` import → REQ-1
- [x] `npx expo prebuild --clean` (after adding `google-services.json`) → native `android/` project generates cleanly with `@react-native-firebase/*`, Google Sign In, VisionCamera permissions, ML Kit OCR, and `expo-sqlite` → REQ-2, REQ-4
- [x] `cd functions && npm run lint && npm run typecheck && npm run build` → exits 0 and emits compiled Cloud Functions v2 JS in `functions/lib/` → REQ-5, REQ-6

## Requirements coverage
- REQ-1 (Expo Router template stripped, `app.config.ts`, NativeWind v4) covered by `expo config`, `expo export`, and dev client boot
- REQ-2 (Custom dev client `eas.json` + all native modules installed) covered by `eas.json` and `expo prebuild --clean`
- REQ-3 (Separate `npm` manifests + mirrored receipt DTO) covered by independent `package.json` and `receipt.ts` check
- REQ-4 (Root `firebase.json` emulators + gitignored Firebase plist/json) covered by `.gitignore`, `firebase.json`, and `expo prebuild`
- REQ-5 (Day one lint, typecheck, and build passing) covered by `apps/mobile` and `functions` check commands
- REQ-6 (`*_cents` integer minor units and zero client API keys) covered by DTO and `.env.example` check
