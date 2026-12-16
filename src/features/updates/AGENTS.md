# Updates Metadata

App version, `runtimeVersion`, and EAS Update channel inspection for `FamilyHub` and release diagnostics.

## Files

- `src/features/updates/info.ts`: Exports `getAppUpdateSummary()` returning `AppUpdateSummary` (`appVersion`, `runtimeVersion`, `channel`, `updateId`, `isEmbeddedLaunch`, `displayLabel`).

## Conventions

- Read `Constants.expoConfig?.version ?? Updates.runtimeVersion ?? null` and fall back safely to `'embedded'` / `null` inside `try/catch` so dev, web, and Jest runtimes never throw.
- Keep Drizzle SQLite migrations additive when shipping `eas update` JS bundles against a pinned `runtimeVersion` (`policy: 'appVersion'` in `app.config.ts`).
- Governing spec: [0014](../../docs/specs/0014-ota-updates-native-dependency-lock/index.md).

## Commands

```bash
npx jest __tests__/app/family-hub.test.tsx
```

_Drafted by /sync from the introducing change, worth a quick human pass._
