# Family Hub and household settings rationale

## Context

> ⚠️ Premise note: The current local first model cannot atomically prove that another offline device has no financial history. This spec can provide a fresh sync and local guard, but it cannot promise a distributed currency lock without a new remote counter or server transaction. The chosen scope documents that limit rather than implying stronger safety.

The app already routes the Home avatar stack to a temporary Family Hub. That screen can read the household and member rows, expose sync status, and sign out, but it does not yet provide the member totals, controlled invite actions, settings form, or personal alert preferences promised by Slice 6.

The data and authorization foundations already exist. `households` and `members` carry every field this feature needs. Typed repositories already enforce admin only household edits and self only member preference edits. Firestore rules and the sync engine enforce the remote equivalents, while the existing period summary query can calculate member totals without a duplicate cache.

The main risk is not performance or scale. It is silently changing the meaning of money, exposing invite codes too broadly, or creating a second state path that diverges from the existing outbox. The feature needs to feel immediate offline while keeping one authoritative write path.

## Options considered

### Option 1: Fix the existing Family Hub in place

Keep `/family-hub`, replace its placeholder sections, and add a typed query plus focused controller and UI components. Use the existing repositories, sync queue, and auth rules.

**Pros**:
- Reuses stable routes, data, authorization, and sync behavior.
- Produces a thin end to end slice early, which matches the project's Tracer Bullet approach.
- Makes review and rollback small.

**Cons**:
- The route currently contains data access and UI together, so it needs focused refactoring.
- Feature specific query and controller boundaries must be added before the screen grows further.

### Option 2: Build a new Family Hub alongside the old screen

Create a separate feature implementation and keep the existing modal until the new screen is proven.

**Pros**:
- Allows a gradual route cutover with a clean boundary.
- Could isolate experimentation if the new design were large.

**Cons**:
- Adds duplicate routes, UI, and query wiring for a low risk replacement.
- Keeping two sources of Family Hub behavior alive creates more drift than risk reduction.

### Option 3: Rewrite Family Hub as one large replacement

Replace the screen, add all actions, and change any supporting repositories in one step.

**Pros**:
- Removes the temporary screen quickly.
- Avoids an intermediate design.

**Cons**:
- Combines UI, data, authorization, and clipboard behavior into one large verification surface.
- Any failure has a wider rollback than the existing code requires.

## Rationale

Option 1 fits the actual system. The screen is already routed and several of its desired behaviors are implemented below the UI. The missing work is a controlled extension, not a new subsystem.

Reusing the repositories also preserves the most important invariants. Local writes stay offline first, monotonic timestamps retain the current merge rule, and Firestore remains the remote security authority. Currency is the one place where that reuse is not enough. The feature requires a fresh pull and local financial history recheck before a change, but it explicitly does not claim a distributed lock the present schema cannot provide.

The feature remains intentionally narrow. Member role management, household name editing, member removal, notification scheduling, and currency conversion stay outside this spec. That boundary keeps Family Hub focused and leaves each later capability with room for its own decision.

