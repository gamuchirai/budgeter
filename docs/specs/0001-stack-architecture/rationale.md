# 0001. Hearth mobile and serverless stack architecture · Rationale

## Context

> ⚠️ Premise note: Family budgets, loan amortization, and receipt line items are relational data. Using Firestore (a document store) instead of Postgres sacrifices SQL joins and multi table constraints across devices. Pairing Firestore with on device SQLite (`expo-sqlite` + Drizzle ORM) gives us fast local relational aggregations while honoring your Firebase preference, provided all cloud writes use household scoped collections, integer minor units, and Firestore transactions for loan balance updates.

Hearth targets families who need to log purchases in under 5 seconds from any tab, scan thermal receipts offline without shipping API keys in the app bundle, and share budgets and loan balances across multiple household devices.

Three technical forces shape the foundation:
1. Native SDK requirements: on device text recognition and camera frame capture require native iOS and Android binaries, ruling out Expo Go.
2. Offline speed: logging an expense in a grocery aisle cannot block on cellular latency, so reads and writes must commit locally first and sync in the background.
3. Secret isolation and solo maintainability: the Gemini API key must sit behind an authenticated server proxy, and one small repo layout (`apps/mobile` and `functions/`) must avoid Metro monorepo hoisting bugs on Windows and EAS Build.

## Options considered

### Option 1: Expo Development Build + Firebase + Local SQLite + NativeWind v4

An Expo Router mobile app in `apps/mobile` using `@react-native-firebase` native SDKs, `expo-sqlite` with Drizzle ORM for local relational queries and an outbox mutation queue, NativeWind v4 for utility styling, `react-native-vision-camera` plus `@react-native-ml-kit/text-recognition` for offline OCR, and Firebase Cloud Functions v2 (Node.js 22 + `@google/genai`) in `functions/` for the Gemini proxy (basis: engineer stack selection and Expo native module workflow).

**Pros**:
- Native Google and Apple Sign In plus offline Firestore cache via `@react-native-firebase` config plugins.
- Instant local SQL queries via `expo-sqlite` + Drizzle ORM for budget totals, search, and safe to spend math without network waits.
- Independent `apps/mobile` and `functions/` packages avoid Metro workspace symlink issues on Windows.

**Cons**:
- Requires maintaining two data models (local Drizzle SQLite schema and Firestore document schema) plus a custom sync outbox.
- Cloud Functions cold starts add latency on occasional receipt scans.
- Requires EAS Build (or a Mac) to compile iOS development binaries from a Windows workstation.

### Option 2: Expo Development Build + Supabase Postgres + PowerSync + StyleSheet

An Expo Router app backed by Supabase Postgres, Supabase Auth, Supabase Storage, Edge Functions for Gemini, and PowerSync for automatic SQLite to Postgres synchronization, styled with typed `StyleSheet` tokens (basis: relational database default for financial ledgers).

**Pros**:
- Single relational data model end to end with native SQL joins, foreign keys, and Postgres row level security.
- Managed bidirectional SQLite sync reduces custom outbox code.

**Cons**:
- Diverges from the team's chosen Firebase ecosystem and introduces PowerSync as an extra hosted vendor.
- Typed `StyleSheet` gives up the Tailwind utility workflow chosen for UI authoring.

### Option 3: Bare React Native CLI + Self Hosted Node/Postgres API

A bare React Native CLI app talking to a custom Express or Fastify container backed by Postgres and S3 object storage.

**Pros**:
- Full control over native code, database queries, and long lived server connections with zero serverless limits.

**Cons**:
- Loses Expo config plugins, EAS Build ergonomics, and managed auth/storage, tripling setup and ops burden for a small team.

## Rationale

Option 1 satisfies every product force while matching the team's confirmed preferences (`1c` Firebase, `2a` passwordless + invite code, `3a` local SQLite outbox, `4b` NativeWind v4, `5a` single household currency). Keeping `apps/mobile` and `functions/` as independent `npm` packages (mirroring the tiny receipt parse DTO instead of hoisting) avoids Metro bundler resolution failures on Windows. Pairing Firestore with `expo-sqlite` + Drizzle ORM mitigates Firestore's lack of relational joins by computing budget rollups, loan progress, and filtered activity feeds directly against local SQLite tables (keeping SQLite as the single local UI read/write source so Firestore's internal offline cache does not fight the outbox). NativeWind v4 uses Tailwind CSS v3, `nativewind/preset`, `global.css`, `nativewind-env.d.ts`, `babel.config.js` (`jsxImportSource: "nativewind"` + `nativewind/babel` preset), `withNativeWind` in `metro.config.js` (also adding `'sql'` to `sourceExts`), and aligned `react-native-reanimated` (`react-native-worklets` if v4), while `@react-native-firebase` on iOS uses `expo-build-properties` with `useFrameworks: "dynamic"` (basis: verified Expo, NativeWind, and React Native Firebase config plugin patterns).

## References

**Project sources**:
- [docs/scope/scope.md](../../scope/scope.md): Hearth product scope, Tracer Bullet build approach, and Beta workflow tier
- [Hearth - Family Finance Prototype.html](../../../Hearth%20-%20Family%20Finance%20Prototype.html): Visual design tokens, layouts, and interaction model

**Practices & standards**:
- Expo Development Builds and Config Plugins for native modules (`expo-dev-client`, `expo-build-properties`)
- NativeWind v4 setup with Tailwind CSS v3 (`withNativeWind` Metro wrapper and `nativewind/babel`)
- Integer minor units (`*_cents`) for monetary arithmetic and UUID `client_id` idempotency keys for offline mutation outboxes
- Server side LLM proxy pattern with local PII scrubbing before network egress

**Links**:
- Search returned redirect links only; canonical documentation domains verified during landscape check: `docs.expo.dev`, `nativewind.dev`, `rnfirebase.io`
