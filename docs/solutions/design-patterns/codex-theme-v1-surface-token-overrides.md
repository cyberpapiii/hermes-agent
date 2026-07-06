---
title: Codex Theme V1 surface token overrides
date: 2026-07-06
category: design-patterns
module: Hermes Desktop theme system
problem_type: design_pattern
component: frontend_stimulus
severity: medium
applies_when:
  - "A Desktop theme must match a reference app's exact chrome, sidebar, composer, message, code-card, or popover surfaces"
  - "Seeded color-mix chains produce close but visibly mismatched surfaces across shared UI components"
  - "Dropdown, context-menu, select, and popover components need theme tokens instead of local component hacks"
  - "Theme typography needs per-preset weight and native platform font stack control"
tags: [hermes-desktop, codex-theme, surface-tokens, popover-surfaces, typography, theme-system]
---

# Codex Theme V1 surface token overrides

## Context

Hermes Dev was being tuned to feel closer to Codex. The Codex Theme V1 preset
already existed, but the theme still did not fully read as Codex because
individual materials drifted: the composer, user message bubbles, code cards,
sidebar highlights, and popover menus all needed exact surface behavior rather
than another pass of general palette tuning.

This was not a runtime bug. It was a design-pattern learning: when a theme is
matching a known product surface, the palette seed is not always enough. The
theme system needs explicit, opt-in surface tokens for materials that must land
on exact colors.

## Guidance

Do not solve this class of visual mismatch with per-component CSS overrides.
Extend the theme contract with optional exact surface overrides, then route
shared components through CSS variables with derived fallbacks.

`surfaceColors` carries exact Codex Theme V1 surfaces for chrome, sidebar,
composer, user bubbles, code cards, popovers, row hover, and row active states.
Themes that need close visual matching can opt in by setting those fields.
Normal Hermes themes can omit them and keep the existing derived `color-mix()`
behavior.

The sharp edge is popovers. `colors.popover` is only a theme seed. It can feed
`--theme-elevated-seed`, and then other variables may still run through
`color-mix()`. If a popup or command menu must use an exact color, add an
explicit surface override and feed it into `--dt-popover`,
`--dt-overlay-surface`, and `--dt-overlay-surface-soft`.

Typography follows the same pattern. Codex-like Electron body type is handled
with theme typography tokens, not a global CSS hack: put the native macOS stack
first in `fontSans`, allow an optional `fontWeight`, and let `body` read
`var(--dt-font-weight, 400)`. For Codex Theme V1, the target body weight is
`445`.

Lock the contract in tests. `presets.test.ts` should assert the Codex preset's
exact surface colors and typography so future theme edits do not collapse the
exact-overrides path back into derived seeds.

## Why This Matters

Per-component CSS makes the design system harder to reason about. It fixes one
visible panel while leaving other shared components on a different derivation
path, so the theme slowly becomes a pile of local exceptions.

Theme-level surface tokens keep ownership in one place. Components still
consume shared CSS variables, exact-match themes get their required surfaces,
and ordinary themes keep their softer generated material. That preserves both
goals: Codex Theme V1 can be exact where it needs to be, while Hermes default
themes do not lose their derived behavior.

This also keeps the customization in the Desktop UI layer. Matching Codex
visual surfaces should not require touching the official Runtime or changing
Gateway contracts.

## When to Apply

- A Desktop theme is trying to match a known UI surface, and palette seeds are
  close but specific materials still feel wrong.
- Multiple shared surfaces need coordinated tuning: chrome, sidebars, composer
  shells, user bubbles, code cards, popovers, row hover states, or row active
  states.
- A theme needs exact font family or weight behavior. Use theme typography
  tokens instead of patching `body` globally for one theme.
- The work can stay in the `desktop-dev` UI/theme layer without changing the
  official Runtime or packaged `/Applications/Hermes.app`.

## Examples

Before, the tempting fix was to patch individual components or tune only the
palette seed:

```css
/* Too local: fixes one surface and bypasses the theme contract. */
[data-slot='popover-content'] {
  background: #2b2b29;
}

/* Too indirect for exact matching: still flows through derived mixing. */
--dt-popover: color-mix(in srgb, var(--ui-bg-elevated) 96%, transparent);
```

After, exact surfaces live in the preset and flow through shared variables:

```ts
surfaceColors: {
  chrome: '#1f1f1e',
  sidebar: '#232322',
  composer: '#2c2c2a',
  composerScrolled: '#2c2c2a',
  userBubble: '#252524',
  codeCard: '#2b2b2a',
  popover: '#2b2b29',
  popoverSoft: '#2b2b29',
  rowHover: '#282826',
  rowActive: '#2e2e2c'
}
```

The CSS variables keep exact overrides optional:

```css
--message-code-fill: var(
  --dt-code-card-background,
  color-mix(in srgb, var(--dt-background) 96%, var(--dt-foreground) 4%)
);

--overlay-surface: var(
  --dt-overlay-surface,
  color-mix(in srgb, var(--ui-bg-elevated) 96%, transparent)
);
```

The theme application layer clears stale exact overrides, then writes only the
ones the current theme defines:

```ts
root.style.removeProperty('--dt-overlay-surface')
root.style.removeProperty('--dt-overlay-surface-soft')
root.style.removeProperty('--dt-popover')

const seeds = {
  ...(surfaces?.popover
    ? { '--dt-overlay-surface': surfaces.popover, '--dt-popover': surfaces.popover }
    : {}),
  ...(surfaces?.popoverSoft || surfaces?.popover
    ? { '--dt-overlay-surface-soft': surfaces.popoverSoft ?? surfaces.popover ?? '' }
    : {})
}
```

Typography follows the same theme-token route:

```ts
const CODEX_SANS =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif, ' +
  EMOJI_FALLBACK

typography: {
  fontSans: CODEX_SANS,
  fontWeight: '445'
}
```

```css
body {
  font-family: var(--dt-font-sans);
  font-weight: var(--dt-font-weight, 400);
}
```

Tests should pin the exact contract rather than only checking that the theme
exists:

```ts
expect(BUILTIN_THEMES['codex-theme-v1']).toMatchObject({
  surfaceColors: {
    codeCard: '#2b2b2a',
    popover: '#2b2b29',
    popoverSoft: '#2b2b29',
    sidebar: '#232322',
    userBubble: '#252524'
  },
  typography: {
    fontSans: expect.stringMatching(/^-apple-system, BlinkMacSystemFont, "SF Pro Text"/),
    fontWeight: '445'
  }
})
```

## Related

- `docs/solutions/architecture-patterns/keep-desktop-customizations-runtime-independent.md`
  is adjacent background for keeping Desktop UI customization independent from
  private Runtime patches.
- [NousResearch/hermes-agent#54322](https://github.com/NousResearch/hermes-agent/issues/54322)
  tracks the broader Desktop visual-polish request.

Relevant commits:

- `f69d34223 fix(desktop): tune codex theme surfaces`
- `b25c35b47 fix(desktop): match codex theme typography`
- `001c8fdfb fix(desktop): tune codex popover surfaces`

Primary files involved:

- `apps/desktop/src/themes/types.ts`
- `apps/desktop/src/themes/context.tsx`
- `apps/desktop/src/themes/presets.ts`
- `apps/desktop/src/themes/presets.test.ts`
- `apps/desktop/src/styles.css`

Verification for the implementation:

- `npm run test:ui --workspace apps/desktop -- src/themes/presets.test.ts`
- `npm run typecheck --workspace apps/desktop`
- `git diff --check`
- `npm run build --workspace apps/desktop`

The production build still reported the known existing CSS optimizer, barrel
module, and large chunk warnings; those were pre-existing warnings, not new
signal from this theme-token work.
