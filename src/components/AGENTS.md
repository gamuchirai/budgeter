# UI Components and Navigation

Shared design system primitives (`src/components/ui/`) and tab bar navigation chrome (`src/components/navigation/`).

## Files

- `src/components/ui/index.ts`: Barrel export for the 18 base primitives plus `PeriodPickerSheet`.
- `src/components/navigation/HearthTabBar.tsx`: Custom four tab bar built on `GlassBar` with an elevated center `+` button.
- `src/components/navigation/QuickAddStubModal.tsx`: Slice 1 placeholder modal opened from `+` or loan reminder actions.

## Conventions

- Source all colors, spacing, radii, typography, and `boxShadow` strings from `src/theme/tokens.ts`; never hardcode hex values inside components.
- Use `AppText` with `tabular` for numeric and currency displays; large display variants cap font scaling at `1.35x`.
- Keep every interactive control at `44pt` by `44pt` minimum touch target (`minHeight: 44`, `minWidth: 44`, or `hitSlop`).
- Use `style={{ boxShadow }}` directly for colored glows and elevations instead of NativeWind shadow classes.
- Governing specs: [0002](../../docs/specs/0002-design-system-ui-foundation/index.md), [0005](../../docs/specs/0005-navigation-shell-home-dashboard/index.md), and [design.md](../../design.md).

## Commands

```bash
npx jest __tests__/components/
```

_Drafted by /sync from the introducing change, worth a quick human pass._
