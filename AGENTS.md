# Hearth

## Stack

- **Language / Runtime**: TypeScript (strict mode), React Native 0.88 + Expo SDK 58 (root `src/`), Node.js 22 (`functions/`)
- **Framework**: Expo Router (`scheme: "hearth"`, New Architecture), Firebase Cloud Functions v2
- **Key dependencies**: `expo-sqlite` + Drizzle ORM, Zustand, NativeWind v4, `@react-native-firebase/*`, `react-native-vision-camera`, `@react-native-ml-kit/text-recognition`, `@google/genai`, `zod`
- **Package manager**: `npm` (separate `package.json` at root and `functions/`)
- **Default development environment**: Android using an EAS development build. Assume native modules are available and do not use Expo Go for development or testing.

## Build approach

**Tracer Bullet**: vertical slices through storage, logic, API, and UI so every piece runs end to end.

## Commands

```bash
npm install && npm --prefix functions install   # Install dependencies
npm start                                        # Start Expo dev client
npm run lint && npm run typecheck                # Lint and typecheck mobile
npm --prefix functions run lint && npm --prefix functions run typecheck
npx jest && npm --prefix functions exec jest     # Run all Jest tests
npm --prefix functions run build                 # Build Cloud Functions
```

## Specs

Stored in `docs/specs/`. Format: `docs/specs/NNNN-title.md`.

## Git

- integration: on
- branch prefix: feat/
- commit: per-milestone

## Rules

- Keep functions pure and data immutable (`const`, `readonly`); push SQLite, network, and store side effects to the edges.
- Return typed error or result objects for expected failures across SQLite, sync, and Cloud Functions; validate inputs and env vars at startup.
- Keep `strict: true` (no `any`); organize mobile code by feature in `src/features/` with thin routes in `src/app/` and named exports outside routes.
- Store money in integer minor units (`*_cents`), follow consistent naming, add brief doc comments on shared APIs, and use conventional commits (`feat:`, `fix:`, `chore:`).
- Tooling targets: keep ESLint + add Prettier across root and `functions/`, add Husky + `lint-staged` commit hooks (lint, format, typecheck), gate features with Jest + RNTL tests, and add a GitHub Actions CI check on push.
- Design system: build all UI to `design.md` (art direction and the maximalist product bar); token values live in CSS.
- Error logging and Crashlytics: `firebase.json` disables raw JS crash capture; route release error reporting through `src/lib/logger.ts` (`log.error`) so PII and financial fields are scrubbed before Crashlytics.
- OTA migrations: keep Drizzle SQLite migrations additive (new nullable columns or tables) so `eas update` JS bundles remain compatible with binaries on the same `runtimeVersion`.

## Agent skills

- [expo-router](.agents/skills/expo-router/): `expo/skills`, Expo Router navigation, tabs, and modal sheets
- [expo-dev-client](.agents/skills/expo-dev-client/): `expo/skills`, custom Expo development client setup and builds
- [expo-design-system](.agents/skills/expo-design-system/): `expo/skills`, design tokens, themes, and reusable components
- [styling-nativewind-v4-expo](.agents/skills/styling-nativewind-v4-expo/): `tristanmanchester/agent-skills`, NativeWind v4 and Tailwind v3 setup and theming
- [react-native-vision-camera](.agents/skills/react-native-vision-camera/): `margelo/react-native-skills`, VisionCamera photo capture and permissions
- [gemini-api-dev](.agents/skills/gemini-api-dev/): `google-gemini/gemini-skills`, `@google/genai` TypeScript SDK and structured JSON output
- [eas-update](.agents/skills/eas-update/): `expo/skills`, EAS Update OTA publishing, channels, and `runtimeVersion`
MCP servers: `chrome-devtools-mcp` (connected), `Expo MCP Server` (recommended), `Context7 MCP` (recommended), `Firebase MCP Server` (recommended)

## Context files

<!-- Nested AGENTS.md files are listed here as they are created -->
- [src/components/AGENTS.md](src/components/AGENTS.md): Shared UI primitives, GlassBar navigation chrome, and modal sheets
- [src/features/auth/AGENTS.md](src/features/auth/AGENTS.md): Passwordless auth, session persistence, and household onboarding state machine
- [src/features/home/AGENTS.md](src/features/home/AGENTS.md): Home dashboard snapshot queries, loan reminders, and period summary cards
- [src/features/updates/AGENTS.md](src/features/updates/AGENTS.md): App version, `runtimeVersion`, and EAS Update channel metadata helper

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
