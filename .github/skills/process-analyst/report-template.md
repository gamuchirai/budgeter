# Report Template: Process Analysis

File path: `docs/reviews/process-NNNN-slug.md`

The `/process-analyst` skill reads this file at write time (Step 3) and follows it exactly.

---

=== REPORT TEMPLATE START ===

# Process analysis: <procedure name>

**Date**: YYYY-MM-DD
**Procedure**: <the procedure as described by the engineer, in their words>
**Scope feature(s)**: <linked scope row(s) with numbers, or "none">
**Spec(s)**: <linked spec path(s), or "none">
**Method**: <code review | live app | both> <if no browser: "(no browser available)">

## Step map

<An ordered list of every discrete action the user takes, from start to
end of the procedure. This is the baseline the findings reference.
Each step includes what the user does, what happens, and where in the
code it lives.>

1. **<User action>** → <what happens> → <feedback shown>
   Code: `<file>:<line>` (or `<module>/<function>`)

2. **<User action>** → <what happens> → <feedback shown>
   Code: `<file>:<line>`

<…continue for every step…>

## Findings

<!-- Each finding is independently actionable. The ID (F-1, F-2, …)
     is stable within this report so other tools can reference it. -->

### Finding F-1: <short title> · <severity> · <category>

<!-- severity: critical | major | minor -->
<!-- category: simplify | ux | bug | scope -->

<Plain language description of what is wrong, why it matters, and what
the user actually experiences. Reference the step map step(s) by number.
Keep it to 2 to 4 sentences.>

**Step(s)**: <step number(s) from the step map, e.g. "3, 4">
**Evidence**: <what you saw in the code, the spec, the live app, or a
combination. Be specific: file paths, line numbers, error messages,
screenshots if from the live app.>
**Recommendation**: <what should change, in plain words. One to two
sentences. Do not prescribe the exact code; that is the owning skill's
job.>
**Next step**: `<the exact /skill command to run>`

<!-- Repeat for each finding. Number sequentially: F-1, F-2, F-3, … -->

### Finding F-2: …

## Summary

<2 to 4 sentences: how many findings total, the breakdown by category
(e.g. 3 simplify, 2 ux, 1 bug) and severity (e.g. 1 critical, 2 major,
3 minor), and the single top recommendation (the one change that would
improve the procedure most).>

**Quick actions** (copy and run):
- `/<skill> <args>`: <one line why>
- `/<skill> <args>`: <one line why>
- `/<skill> <args>`: <one line why>

<!-- List every unique /skill command from the findings, deduplicated.
     If multiple findings point to the same skill invocation, list it
     once with a combined reason. Order by severity (critical first). -->

=== REPORT TEMPLATE END ===

---

## Naming conventions

- Format: `process-NNNN-slug.md`
- NNNN: zero padded 4 digit number, scan `docs/reviews/` for existing `process-*.md` files
- Slug: kebab case summary of the procedure, max 5 words, no articles, lowercase
- Examples: `process-0001-student-booking-flow.md`, `process-0002-tutor-onboarding.md`

## Severity values

| Severity | Meaning |
|---|---|
| `critical` | The user cannot complete the procedure, or data is lost or corrupted. |
| `major` | The user can complete the procedure, but the experience is clearly wrong or frustrating. |
| `minor` | A polish issue that doesn't block or confuse, but should be better. |

## Category values

| Category | What it means | Routes to |
|---|---|---|
| `simplify` | An unnecessary or redundant step. Could be removed, merged, or automated. | `/develop`, `/architect`, or `/scope` depending on whether it needs code, a design decision, or a scope change. |
| `ux` | A friction or clarity issue. The step exists but the experience is worse than it needs to be. | `/architect` for design changes, `/develop` or `/debug` for straightforward fixes. |
| `bug` | A broken path or wrong behaviour. Something doesn't work as the spec or user expects. | `/debug` |
| `scope` | A missing capability. The user would reasonably expect this but it doesn't exist. | `/scope` to enroll the feature. |

## Writing rules

- **Be specific.** "The error message is unclear" is not a finding. "After payment fails, the user sees 'Error 500' with no explanation or retry option (step 7)" is.
- **Reference the step map.** Every finding cites which step(s) it applies to.
- **One finding per issue.** Don't bundle "the form is confusing AND the error is bad" into one finding; split them.
- **Plain language.** The engineer reading this may not have written the code. Explain what the user experiences, not what the code does wrong.
- **Exact commands.** The `**Next step**:` line is copy and paste ready. Include the feature name, symptom, or description the target skill needs.
