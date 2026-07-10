---
title: Keep Desktop customizations runtime-independent
date: 2026-07-04
last_updated: 2026-07-05
category: architecture-patterns
module: Hermes Desktop/runtime update boundary
problem_type: architecture_pattern
component: development_workflow
severity: medium
applies_when:
  - "Custom Desktop UI behavior depends on private runtime or gateway changes"
  - "Hermes upstream updates need to remain installable through the normal app update flow"
  - "A feature could become an upstream PR but has not landed in official runtime yet"
tags: [hermes-desktop, runtime-boundary, update-safety, gateway-events]
---

# Keep Desktop customizations runtime-independent

## Context

Hermes Desktop was being customized in a dev worktree while the official Hermes runtime was also changing quickly. A private runtime experiment added live `context.pressure` gateway events and extra usage fields such as `context_source`, `context_used_estimated`, and `context_used_measured`. The Desktop branch began to depend on those fields.

That created the wrong maintenance shape. Rob's normal update flow is the app's built-in update button, and Hermes can ship multiple updates per day. Any feature that requires carrying a private runtime patch makes that simple update path fragile.

## Guidance

Keep Desktop customization in the Desktop branch unless the runtime change has landed upstream. A local Desktop branch can refine UI, theme, layout, transcript rendering, and official API consumption, but it should not require a private runtime event or payload shape to keep working.

When a runtime experiment is valuable but not upstream yet:

1. Extract or preserve it as an upstream PR candidate.
2. Remove Desktop code that depends on it from the daily dev branch.
3. Keep Desktop on official runtime contracts such as `session.info`, `session.context_breakdown`, and standard usage fields.
4. Do not add a fallback layer that tries to support both the private runtime and official runtime unless the compatibility path is genuinely productized.

The cleanup for this case removed the non-upstream path:

```text
context.pressure
context_source
context_used_estimated
context_used_measured
applyContextPressureEvent
mergeContextPressure
```

The Desktop context meter stayed intact by using the official context fields:

```text
context_used
context_max
context_percent
session.context_breakdown
```

After Rob updates the production app through the normal Hermes update button, update the dev Desktop by rebasing only the Desktop worktree branch onto the refreshed official runtime baseline:

```bash
cd ~/.hermes/hermes-agent/.worktrees/desktop-dev
npm run update:desktop-dev
```

The daily invariant is simple: production Hermes can update itself; the official runtime checkout stays clean; the dev Desktop branch rebases forward onto that official checkout head and keeps only UI-layer changes.

## Self-improving update loop

The dev update command is a bounded loop, not a manual checklist:

```bash
cd ~/.hermes/hermes-agent/.worktrees/desktop-dev
npm run update:desktop-dev
```

Contract:

- Trigger or goal: Rob has already updated production Hermes, and the Desktop dev branch should catch up to the new official runtime baseline.
- Observable state: official runtime branch/head/status in `~/.hermes/hermes-agent`, dev branch/head/status in `.worktrees/desktop-dev`, package-file diffs, product-code guard searches, test/build results, and the live Hermes Dev process path.
- Action set: rebase `desktop-dev` onto the current official runtime checkout commit, conditionally run `npm install --workspace apps/desktop`, run fixed checks, build, and open `~/Applications/Hermes Dev.app`.
- Fixed check: clean official runtime checkout, clean `desktop-dev`, no private runtime context-pressure fields in product code, no stale old dev worktree names, typecheck, focused UI tests, `git diff --check`, build, clean final dev status, and launched process containing `desktop-dev`.
- Continuation rule: continue only to the next fixed step after the previous check passes; there is no exploratory retry loop.
- Stop rule: `complete` or `no-op` when all checks pass; `unsafe` for dirty or wrong-branch state; `blocked` for rebase conflicts; `failed` for dependency, typecheck, test, build, guard, or launch failures.
- Budgets: one rebase attempt, one conditional install, one typecheck, one focused UI test run, one build, one launch verification, no automatic conflict resolution.
- Gates: do not stash, reset, push, edit official runtime code, or invent compatibility fallbacks without a separate explicit decision. The one deletion exception is source-adjacent `.js` output in official `main` or `desktop-dev` when every untracked path is a verified TypeScript emit under `apps/desktop/src` or `apps/shared/src`; mixed untracked state remains unsafe.
- Trace: append JSONL to `~/.hermes/logs/desktop-dev-update-loop.jsonl` with run id, state snapshots, actions, check results, stop reason, and output tails.
- Handoff: report official head, dev head, checks passed or failed, trace path, and whether Hermes Dev is running from `desktop-dev`.

The self-improvement rule is evidence based: when the same failure class repeats in the trace log, promote it into `update-dev-after-hermes-update.cjs` as a fixed guard or conditional step. Do not rely on chat memory, and do not add fallback behavior unless it becomes a productized official-runtime contract.

## Why This Matters

This keeps the user's agent state and update flow boring. The official runtime can update freely, while the dev Desktop branch remains a UI customization surface rather than a shadow runtime fork.

It also prevents dead code. If Hermes never accepts the runtime PR, the Desktop branch will not keep carrying a half-wired event handler, extra type fields, or explanatory UI copy that can never fire against official releases.

This also reduces Rob's manual load. The production app remains the boring update surface, while the dev app is just a rebuilt view onto the same `HERMES_HOME`. Re-granting permissions, splitting agent state, or carrying private backend patches should not be part of the normal update ritual.

## When to Apply

- A Desktop UI change wants richer runtime data than official Hermes exposes.
- A gateway or runtime patch is useful enough to propose upstream but not safe to depend on locally.
- The same user needs prod and dev Desktop to share one agent state without making normal updates scary.
- A branch has started mixing UI customization with backend runtime behavior.

## Examples

Before cleanup, Desktop listened for a private gateway event:

```ts
if (event.type === 'context.pressure') {
  applyContextPressureEvent(sessionId, payload ?? {})
}
```

That event only existed in a local runtime patch. After cleanup, Desktop relies on the official pull-based context breakdown path:

```ts
await fetchSessionContextUsage(sessionId, requestGateway)
```

The same principle applies to types. Avoid extending shared UI state with fields that only a private runtime emits:

```ts
// Avoid for daily Desktop branches unless upstream supports it.
context_source?: 'awaiting' | 'estimated' | 'measured' | 'mixed'
context_used_estimated?: number
context_used_measured?: number
```

Use the official fields instead:

```ts
context_max?: number
context_percent?: number
context_used?: number
```

The rebase after the 2026-07-05 production update kept the custom UI branch on `desktop-dev` at `d456e6a2e chore(desktop): keep dev launch update-safe`. The guard search returned no product-code references to:

```text
context.pressure
context_source
context_used_estimated
context_used_measured
mergeContextPressure
compute_context_pressure
```

## Related

- This entry was refreshed in place after high overlap was detected during `/ce-compound`; do not create a parallel doc for the same runtime-independence pattern.
- The private runtime context-pressure experiment is still useful as an upstream proposal, but the daily Desktop branch should not depend on it.
