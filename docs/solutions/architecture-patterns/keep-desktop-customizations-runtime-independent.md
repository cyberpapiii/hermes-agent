---
title: Keep Desktop customizations runtime-independent
date: 2026-07-04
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

## Why This Matters

This keeps the user's agent state and update flow boring. The official runtime can update freely, while the dev Desktop branch remains a UI customization surface rather than a shadow runtime fork.

It also prevents dead code. If Hermes never accepts the runtime PR, the Desktop branch will not keep carrying a half-wired event handler, extra type fields, or explanatory UI copy that can never fire against official releases.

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

## Related

- No earlier `docs/solutions/` entry existed in this worktree.
- The private runtime context-pressure experiment is still useful as an upstream proposal, but the daily Desktop branch should not depend on it.
