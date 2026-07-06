import type * as React from 'react'

import { cn } from '@/lib/utils'

import { resolveSidebarSectionIcon, type SidebarSectionKind } from './sidebar-section-icons'

interface SidebarPanelLabelProps extends React.ComponentProps<'span'> {
  hideIcon?: boolean
  icon?: React.ReactNode
  section?: SidebarSectionKind
}

export function SidebarPanelLabel({
  children,
  className,
  hideIcon = false,
  icon,
  section,
  ...props
}: SidebarPanelLabelProps) {
  const leading = hideIcon ? null : resolveSidebarSectionIcon(section, icon)

  return (
    <span
      className={cn(
        'flex min-w-0 items-center gap-1.5 pl-2 text-[0.64rem] font-semibold uppercase tracking-[0.16em] text-(--theme-primary)',
        className
      )}
      {...props}
    >
      {leading}
      <span className="min-w-0 truncate leading-none">{children}</span>
    </span>
  )
}
