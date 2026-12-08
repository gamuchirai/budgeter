# Verify: UI refinement and demo parity · spec 0010 · updated 2026-12-08

_Steps derived from spec 0010 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

- [ ] On iOS and Android, open each tab and scroll to the final item. Expect the content to clear the glass bar and raised `+` button with no hidden tap targets. → AC-1
- [ ] Use a zero bottom inset and a 34pt bottom inset. Expect clearance to use the live inset with the 16pt floor, not a fixed 120pt value. → AC-1, AC-3
- [ ] Inspect the centered `+` button. Expect a 60pt circle, 4pt canvas ring, 30pt protrusion, and an unclipped glow and touch area on both platforms. → AC-2
- [ ] Inspect `Home`, `Budgets`, `Loans`, `Activity`, and `FamilyHub` at 320pt width. Expect existing 22pt titles, 16pt gutters, 44pt minimum headers, no horizontal overflow, and no overlapping actions. → AC-4, AC-6
- [ ] Open `QuickAddSheet`, `DatePickerSheet`, `TransactionDetailSheet`, `PeriodPickerSheet`, and `MemberFilterSheet` on a device with a top notch and a large bottom gesture inset. Expect no content under either safe area. → AC-5
- [ ] Open `BudgetDetailSheet`, `BudgetFormSheet`, `CategoryFormModal`, `LoanDetailSheet`, and `LoanFormModal` with extreme top and bottom insets. Expect the modal surface, primary actions, and close control to remain visible. → AC-5
- [ ] Focus text fields in Quick Add, budget forms, category form, loan form, sign in, onboarding, and join. Raise the keyboard and scroll. Expect the primary action to remain reachable on iOS and Android. → AC-5
- [ ] Set large display text to the 1.35x cap and inspect interactive controls at 320pt. Expect controls to remain at least 44pt by 44pt and header actions to stay separated. → AC-6
- [ ] Change the live bottom inset at runtime or between device profiles. Expect the tab clearance, glass bar padding, and overlay footer padding to recompute from that value. → AC-1, AC-3
- [ ] Read the safe bottom padding from the shared inset helper. Expect `Math.max(insets.bottom, spacing.lg)` to feed each sheet and native modal action area. → AC-5
- [ ] Read the top inset from the shared inset helper. Expect Gorhom sheets to receive it through `topInset`, and native modal surfaces to reserve it at the root. → AC-5
- [ ] Inspect the screen header values. Expect the existing title typography to come from `typography.title`, and the minimum height to come from `spacing.screenHeaderMinHeight`. → AC-4

## Commands

- [ ] `npm run typecheck` → passes with no TypeScript errors → AC-1, AC-2, AC-3, AC-4, AC-5, AC-6
- [ ] `npm run lint` → passes with no Expo lint errors → AC-1, AC-2, AC-3, AC-4, AC-5, AC-6
- [ ] `npx jest --runInBand` → passes the full mobile Jest suite, including navigation geometry and zero inset regressions → AC-1, AC-2, AC-3, AC-5, AC-6

## Acceptance criteria coverage

- AC-1 covered by tab scroll checks, inset change checks, typecheck, lint, and tests.
- AC-2 covered by FAB inspection, typecheck, lint, and tests.
- AC-3 covered by zero and 34pt inset checks, typecheck, lint, and tests.
- AC-4 covered by 320pt header inspection, typecheck, and lint.
- AC-5 covered by every named overlay and form keyboard check, plus shared value source checks.
- AC-6 covered by 320pt layout, 1.35x text, touch target inspection, lint, and tests.
