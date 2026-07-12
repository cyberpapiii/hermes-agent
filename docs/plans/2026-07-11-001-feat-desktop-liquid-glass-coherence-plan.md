---
title: "feat: Promote composer liquid-glass to dock-adjacent chat floaters"
date: 2026-07-11
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: ce-plan-bootstrap
execution: code
type: feat
target_repo: hermes-agent
origin: Rob-approved liquid-glass coherence for Hermes Dev desktop (desktop-dev)
---

# feat: Promote composer liquid-glass to dock-adjacent chat floaters

## Goal Capsule

Make dock-adjacent chat floaters share the composer’s full liquid-glass material (translucent fill + blur/saturate + inset specular shadow + gradient rim) so floating chrome reads as one family — without glassing structural chrome, dialogs, or message content, and without violating PRODUCT.md’s ban on noisy glass panels.

Authority: `apps/desktop/PRODUCT.md`, `apps/desktop/DESIGN.md`, existing composer recipe in `apps/desktop/src/styles.css` + `apps/desktop/src/components/chat/composer-dock.ts`.

Stop when high-priority floaters match the composer family, DESIGN.md documents the elevation ladder, and verification below passes. Do not expand into medium menus or structural chrome in this plan.

## Product Contract

### Summary

Promote the composer’s liquid-glass recipe onto high-priority dock-adjacent floaters via a shared token/primitive, keep quieter overlays on `shadow-nous` / soft surface elevation, preserve the status-stack square bottom lip into the composer, and update DESIGN.md so the ladder is explicit.

### Requirements

- R1. High-priority floaters use the same liquid-glass material family as the composer: translucent fill (or approved sibling fill), blur + saturate, specular inset + soft drop shadow, and gradient hairline rim — not a flat border + unrelated drop shadow.
- R2. Surfaces in scope: completion drawer, attach (`+`) menu, status/Tasks stack cards, scroll-to-bottom control, and approval fallback floater.
- R3. Status/Tasks lip keeps square bottom corners so it meets the composer flush; glass fill/blur/specular may apply without forcing a full rounded bottom rim that opens a gap.
- R4. Sidebars, dialogs/HUDs, user bubbles, message panels, settings density, tooltips, statusbar, and pet chrome stay on their current elevation languages (opaque / `shadow-nous` / message surface) — not liquid glass.
- R5. Quiet global menus (dropdown/select/context/popover defaults, timeline, notifications, starmap, chips) stay on the quieter overlay language for this plan; no medium-pass migration.
- R6. Shared recipe lives in tokens + one reusable helper/class — call sites do not invent one-off blur/shadow/rim literals.
- R7. PRODUCT.md anti-reference holds: glass stays purposeful and calm (dock-adjacent family only), not decorative everywhere.
- R8. DESIGN.md documents the elevation ladder: liquid-glass (composer family) vs soft surface overlay vs `shadow-nous` dialog/HUD.
- R9. Reduced-motion and theme skins continue to behave; no new motion beyond existing 150ms material transitions.

### Actors

- Rob / Hermes Dev user viewing chat with composer dock + floaters.
- Implementer on `desktop-dev` (UI-only; no private runtime patches).

### Scope Boundaries

In:
- Shared liquid-glass tokens/primitive extracted from the composer recipe.
- Migration of R2 call sites onto that primitive.
- DESIGN.md elevation docs + checklist update.

Out:
- Medium quiet menus / chips / notifications / starmap.
- Dialogs, install/onboarding/boot HUDs, sidebars, message bubbles/panels.
- Runtime / gateway / session behavior.
- Prod `/Applications/Hermes.app` packaging (Dev desktop worktree only).

### Acceptance Examples

- AE1. With chat scrolled and `/` completion open, the drawer rim/blur/specular reads like the composer surface, not like a soft popover with a flat border.
- AE2. Tasks/status lip still tucks into the composer with square bottom corners and no visible rounded gap at the seam.
- AE3. Scroll-to-bottom and approval-fallback floaters share the glass family; a settings dialog still uses `shadow-nous` + opaque/card fill.
- AE4. Opening a generic dropdown in settings still uses quiet soft-surface / `shadow-nous` language — not the composer rim recipe.

## Planning Contract

### Key Technical Decisions

- KTD1. Extract a shared liquid-glass surface recipe from the composer (tokens for rim gradient + specular shadow; CSS attribute/class for `::after` rim; TS helper for blur/saturate + shadow wiring) rather than patching each floater independently.
  Rationale: DESIGN.md “one source per concern”; composer already owns the only complete recipe.
- KTD2. Keep three elevation rungs explicit: (1) liquid-glass composer family for dock-adjacent floaters, (2) soft translucent overlay for quiet menus (`--overlay-surface*` + `--shadow-surface-soft`), (3) `shadow-nous` + `--stroke-nous` for dialogs/HUDs.
  Rationale: PRODUCT.md bans noisy glass; DESIGN.md currently collapses overlays onto `shadow-nous` — this plan clarifies rather than glassing everything.
- KTD3. Status lip: apply glass material on the card but keep `border-bottom-*-radius: 0` and omit bottom rim segment (or mask rim) so the seam stays flush.
  Rationale: Rob-approved call-out; existing lip CSS is load-bearing.
- KTD4. `composerPanelCard` upgrades from soft-surface shadow to liquid-glass shadow + rim while keeping an explicit fill (not `--composer-fill`) so portaled menus stay consistent inside/outside the composer root.
  Rationale: Comment in `composer-dock.ts` already requires fill independence for portaled attach/completion UIs.
- KTD5. Prefer generalizing existing `[data-slot='composer-surface']::after` into a reusable `[data-liquid-glass]` (or equivalent) selector over duplicating the mask/rim block.
  Rationale: Rim CSS is non-trivial (mask composite); one copy only.

### Assumptions

- Approved defaults from scoping: high-only scope; shared primitive; quiet overlays stay quieter; status square lip preserved.
- Work lands on Hermes `desktop-dev` worktree UI only.
- Visual verification is primarily Dev app eyeballing + typecheck/tests; no new visual regression harness required unless one already exists for desktop CSS helpers.

### Technical Design

Current complete recipe (composer only):

1. Fill: `--composer-fill` (theme ladder rest/scrolled/drawer).
2. Blur: `composerSurfaceGlass` (`backdrop-blur` 0.875rem + saturate 1.16).
3. Specular elevation: `--shadow-composer-surface` (+ strong on focus).
4. Rim: `[data-slot='composer-surface']::after` using `--composer-rim-gradient`.

Gaps today:

| Surface | Blur | Specular shadow | Gradient rim |
| --- | --- | --- | --- |
| Composer surface | yes | yes | yes |
| Fallback surface | yes | yes | yes |
| `composerPanelCard` (completion/attach) | yes | no (`--shadow-surface-soft`) | no |
| Status stack cards | yes (dock card) | partial (lip zeros shadow) | no |
| Scroll-to-bottom | partial / different | no | flat border |
| Approval fallback | different blur | message shadow | no |

Target shape (directional, not implementation choreography):

```
tokens: --liquid-glass-* aliases OR keep --composer-* names as family tokens
css: [data-liquid-glass] { shadow + ::after rim }
ts: liquidGlassSurface / update composerPanelCard + dock helpers
migrate: R2 call sites set data attribute / helper classes
docs: DESIGN.md Surfaces & elevation ladder
```

### Sequencing

1. Tokens + shared CSS rim/shadow primitive (composer continues to work via alias or dual selector).
2. Upgrade `composer-dock.ts` helpers (`composerSurfaceGlass`, `composerPanelCard`, `composerDockCard`).
3. Migrate scroll-to-bottom + approval fallback onto the helper.
4. Status lip special-case (square bottom / rim mask).
5. DESIGN.md ladder + checklist.
6. Typecheck + focused tests + Dev visual spot-check.

## Implementation Units

### U1. Extract shared liquid-glass tokens and rim primitive

**Goal:** One CSS source for specular shadow + gradient rim usable beyond `composer-surface`.

**Requirements:** R1, R6, R9

**Dependencies:** None

**Files:**
- `apps/desktop/src/styles.css`
- `apps/desktop/src/components/chat/composer-dock.ts` (or a sibling `liquid-glass.ts` if splitting keeps dock concerns clearer — prefer extending `composer-dock.ts` unless file size argues otherwise)

**Approach:**
- Generalize the rim `::after` block so composer surface and new floaters share it (attribute selector or shared class).
- Keep existing `--composer-rim-*` / `--shadow-composer-surface*` as the token source of truth (alias if renaming for clarity).
- Ensure `prefers-reduced-motion` still collapses transitions.
- Composer visual must not regress: same blur, shadow, rim at rest and focus-within.

**Patterns to follow:**
- Existing `[data-slot='composer-surface']` / `.composer-fallback-surface` blocks in `styles.css`.
- `composerSurfaceGlass` in `composer-dock.ts`.

**Test scenarios:**
- Shared helper/class string includes blur + saturate and references `--shadow-composer-surface` (or family alias), not `--shadow-surface-soft`.
- Composer surface selector still receives rim styles after generalization (characterization: attribute/class present on composer markup path).
- Reduced-motion media query still targets the shared rim/shadow transition selectors.

### U2. Upgrade composer panel + dock helpers and migrate high floaters

**Goal:** Completion drawer, attach menu, scroll-to-bottom, and approval fallback consume the shared liquid-glass helper.

**Requirements:** R1, R2, R6, R7

**Dependencies:** U1

**Files:**
- `apps/desktop/src/components/chat/composer-dock.ts`
- `apps/desktop/src/app/chat/composer/completion-drawer.tsx`
- `apps/desktop/src/app/chat/composer/context-menu.tsx`
- `apps/desktop/src/app/chat/scroll-to-bottom-button.tsx`
- `apps/desktop/src/components/assistant-ui/tool/approval.tsx`
- Optional test: `apps/desktop/src/components/chat/composer-dock.test.ts` (new) for class-contract assertions

**Approach:**
- Evolve `composerPanelCard` to liquid-glass shadow + rim hook while keeping independent soft fill for portaled panels.
- Replace scroll-to-bottom’s flat `border-border/65` + ad-hoc blur with the shared recipe (approval morph state may keep primary tint without inventing a second glass system).
- Replace approval-fallback’s message-surface shadow/blur with the shared recipe; keep layout/positioning vars unchanged.
- Do not change dropdown/select/context/popover base primitives.

**Patterns to follow:**
- Current `composerPanelCard` consumers (completion drawer, attach menu).
- Positioning/clearance CSS vars already used by jump button and approval fallback.

**Test scenarios:**
- `composerPanelCard` class contract includes liquid-glass shadow token and rim hook; excludes sole reliance on `--shadow-surface-soft` as the surface edge.
- Scroll-to-bottom default classes no longer use `border-border/65` as the primary edge.
- Approval fallback floater classes reference liquid-glass helper / family tokens, not `--shadow-message-surface` alone.
- Attach menu and completion drawer still compose `composerPanelCard` (import/usage intact).

### U3. Status/Tasks lip: glass without breaking the composer seam

**Goal:** Status stack cards read as the same glass family while square bottom lip remains flush with the composer.

**Requirements:** R1, R2, R3

**Dependencies:** U1, U2

**Files:**
- `apps/desktop/src/app/chat/composer/status-stack/index.tsx`
- `apps/desktop/src/styles.css` (`[data-slot='composer-status-card']` / lip rules)
- Related row files only if fill/shadow overrides fight the shared recipe

**Approach:**
- Keep `composer-status-card--lip` square bottom corners and tuck margin behavior.
- Apply glass blur/fill; for lip cards, suppress bottom specular/rim or keep `box-shadow: none` on the tucked edge while non-lip / stacked cards can show full specular.
- Preserve darker `--composer-status-fill` differentiation from the composer input fill.
- Do not reintroduce rounded bottom corners on the lip.

**Patterns to follow:**
- Existing lip CSS comments and `composerDockCard('top')` usage in status-stack.
- Recent status fill / square-corner fixes already on `desktop-dev`.

**Test scenarios:**
- Lip class still forces `border-bottom-left-radius: 0` and `border-bottom-right-radius: 0` (CSS characterization or snapshot of critical rules if tested via exported constants).
- Status card continues to paint `--composer-status-fill` (not plain `--composer-fill`) so the lip stays slightly darker.
- Non-destructive: status stack measured-height / tuck vars unchanged.

### U4. Document the elevation ladder in DESIGN.md

**Goal:** DESIGN.md stops implying every overlay is only `shadow-nous`; documents liquid-glass vs quiet soft surface vs dialog/HUD.

**Requirements:** R5, R7, R8

**Dependencies:** U1–U3 (write after behavior exists so docs match code)

**Files:**
- `apps/desktop/DESIGN.md`

**Approach:**
- Add a short Surfaces & elevation subsection for the three rungs and name which surfaces belong where.
- Update the before-you-add checklist so liquid-glass is allowed only for the composer family, not as a default for new overlays.
- Keep PRODUCT.md unchanged unless a one-line cross-reference helps; do not weaken the noisy-glass anti-reference.

**Test scenarios:**
- Doc review: DESIGN.md mentions liquid-glass composer family and explicitly keeps dialogs on `shadow-nous`.
- Doc review: checklist does not instruct “glass everything.”

## Verification Contract

Repo commands (from `apps/desktop` unless noted):

```bash
# typecheck / unit — use the repo’s existing desktop scripts
npm run typecheck
# if present for desktop package; otherwise from apps/desktop package.json scripts
npm test -- --run src/components/chat/composer-dock.test.ts
```

Manual Dev desktop spot-check (Hermes Dev.app / `npm run dev` in worktree):

1. Composer rest + focus-within rim/specular unchanged.
2. Open `/` completion + attach menu — glass family match.
3. Active Tasks/status lip — square seam into composer.
4. Scroll away — jump button glass; trigger approval fallback if feasible — glass family, not message panel.
5. Open a settings dialog + a settings dropdown — still quiet / `shadow-nous` or soft overlay, not composer rim.

Quality gates:
- No new raw hex/rgba at call sites (tokens only).
- No medium-menu migration.
- UI-only on `desktop-dev`; no runtime patches.

## Definition of Done

- All Implementation Units complete with their test scenarios addressed.
- R1–R9 satisfied; AE1–AE4 hold on Dev desktop.
- DESIGN.md elevation ladder updated.
- Typecheck clean for touched desktop TS.
- No scope creep into dialogs/sidebars/message chrome or medium menus.

## Appendix

### Scoping synthesis (confirmed)

High-only floaters; shared primitive; quiet overlays stay quieter; status square lip preserved. Target: Hermes Dev desktop (`desktop-dev`).

### Research breadcrumbs

- Full recipe: `apps/desktop/src/styles.css` (`--composer-rim-*`, `--shadow-composer-surface*`, `[data-slot='composer-surface']::after`).
- Helpers: `apps/desktop/src/components/chat/composer-dock.ts`.
- Partial adopters: completion-drawer, context-menu attach, status-stack, scroll-to-bottom-button, approval fallback.
- Quiet overlays: `dropdown-menu.tsx`, `select.tsx`, `context-menu.tsx`, `popover.tsx`, `floating-hud.ts`, `dialog.tsx`.
