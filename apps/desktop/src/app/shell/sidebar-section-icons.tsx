import type { Icon } from '@phosphor-icons/react'
import {
  Clock,
  ClockCounterClockwise,
  FolderOpen,
  Folders,
  GitDiff,
  MagnifyingGlass,
  PushPin
} from '@phosphor-icons/react'
import type * as React from 'react'

import { SidebarPhosphorGlyph } from './sidebar-phosphor'

/** Every collapsible sidebar section header kind — chat left rail + right rail. */
export type SidebarSectionKind =
  | 'cron'
  | 'files'
  | 'pinned'
  | 'projects'
  | 'results'
  | 'review'
  | 'sessions'

const SECTION_ICONS: Record<SidebarSectionKind, Icon> = {
  cron: Clock,
  files: FolderOpen,
  pinned: PushPin,
  projects: Folders,
  results: MagnifyingGlass,
  review: GitDiff,
  sessions: ClockCounterClockwise
}

export { SIDEBAR_SECTION_LEAD_CLASS } from './sidebar-phosphor'

export function SidebarSectionIcon({
  className,
  kind
}: {
  className?: string
  kind: SidebarSectionKind
}) {
  return <SidebarPhosphorGlyph className={className} icon={SECTION_ICONS[kind]} />
}

export function resolveSidebarSectionIcon(
  section: SidebarSectionKind | undefined,
  icon: React.ReactNode | undefined
): React.ReactNode {
  if (icon) {
    return icon
  }

  if (!section) {
    return null
  }

  return <SidebarSectionIcon kind={section} />
}
