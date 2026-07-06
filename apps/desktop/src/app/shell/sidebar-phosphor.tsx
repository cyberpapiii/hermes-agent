import type { Icon } from '@phosphor-icons/react'
import type * as React from 'react'

import { cn } from '@/lib/utils'

/** Shared section-header lead box — matches sidebar row leads (`chrome.tsx`). */
export const SIDEBAR_SECTION_LEAD_CLASS = 'grid size-3.5 shrink-0 place-items-center'

/** Phosphor regular — softer, slightly thicker than thin Lucide/Codex. */
export const SIDEBAR_PHOSPHOR_WEIGHT = 'regular' as const

export const SIDEBAR_PHOSPHOR_SIZE = 14

export const SIDEBAR_NAV_PHOSPHOR_SIZE = 16

const SECTION_ICON_CLASS = 'text-(--ui-text-tertiary)'

export function SidebarPhosphorGlyph({
  className,
  icon: Glyph
}: {
  className?: string
  icon: Icon
}) {
  return (
    <span aria-hidden className={cn(SIDEBAR_SECTION_LEAD_CLASS, className)}>
      <Glyph className={SECTION_ICON_CLASS} size={SIDEBAR_PHOSPHOR_SIZE} weight={SIDEBAR_PHOSPHOR_WEIGHT} />
    </span>
  )
}

/** Nav row icons — call site still owns size/color via className. */
export function sidebarPhosphorNavIcon(Glyph: Icon): React.ComponentType<{ className?: string }> {
  function SidebarNavPhosphorIcon({ className }: { className?: string }) {
    return (
      <Glyph className={className} size={SIDEBAR_NAV_PHOSPHOR_SIZE} weight={SIDEBAR_PHOSPHOR_WEIGHT} />
    )
  }

  SidebarNavPhosphorIcon.displayName = `SidebarNavPhosphorIcon(${Glyph.displayName ?? Glyph.name})`

  return SidebarNavPhosphorIcon
}
