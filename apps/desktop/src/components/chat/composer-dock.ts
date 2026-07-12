import { cn } from '@/lib/utils'

/**
 * The composer surface and the status/queue stack paint ONE shared
 * `--composer-fill` var. The state ladder (rest / scrolled) lives in styles.css
 * on `[data-slot='composer-root']`, so the layers can never disagree.
 */
export const composerFill = 'bg-(--composer-fill)'

/** Backdrop treatment for liquid-glass surfaces. Harmless when the fill
 *  goes opaque (drawer open) — nothing shows through to blur. */
export const composerSurfaceGlass = cn(
  'backdrop-blur-[0.875rem] backdrop-saturate-[1.16] [-webkit-backdrop-filter:blur(0.875rem)_saturate(1.16)]',
  'transition-[background-color] duration-150 ease-out'
)

/**
 * Shared liquid-glass material for the composer family (dock + floaters).
 * CSS in styles.css owns the gradient rim via `.liquid-glass-surface::after`.
 * Specular shadow is also a Tailwind class so `cn`/`twMerge` can replace quieter
 * overlay shadows (e.g. DropdownMenuContent `--shadow-surface-soft`).
 * Host must already be positioned (relative/absolute/fixed) for the rim pseudo —
 * do not add `relative` here; it would twMerge away consumer `absolute`.
 */
export const liquidGlassSurface = cn(
  'liquid-glass-surface shadow-[var(--shadow-composer-surface)]',
  composerSurfaceGlass
)

type ComposerDockEdge = 'bottom' | 'full' | 'top'

const composerDockEdge = (edge: ComposerDockEdge) =>
  cn(
    'border border-transparent',
    edge === 'full'
      ? 'rounded-[1.375rem]'
      : edge === 'top'
        ? 'rounded-t-[1.375rem] border-b-0'
        : 'rounded-b-[1.375rem] border-t-0'
  )

/** Glassy docked card — the status stack / queue. Paints the SAME
 *  `--composer-fill` as the surface, so rest / scrolled / focused / drawer-open
 *  all match the composer by construction. */
export const composerDockCard = (edge: ComposerDockEdge = 'top') =>
  cn(composerDockEdge(edge), 'relative', composerFill, liquidGlassSurface)

/** Floating composer panel skin — the `/`·`@`·`?` completion drawer and the
 *  attach (`+`) menu. Full liquid-glass family (blur + specular + rim).
 *  Uses an explicit fill (not `--composer-fill`) so it renders identically
 *  whether mounted inside the composer or portaled out of it.
 *  Visual skin only — consumers add their own size/position/padding. */
export const composerPanelCard = cn(
  'rounded-[var(--overlay-surface-radius)] border border-transparent text-[length:var(--conversation-tool-font-size)]',
  'bg-(--overlay-surface-soft)',
  liquidGlassSurface
)
