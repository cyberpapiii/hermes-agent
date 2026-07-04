import { type ComponentProps, memo, type ReactNode, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tip, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

// Shared statusbar chrome — one text step + one icon size for the whole strip.
export const STATUSBAR_ICON_SIZE = 'var(--statusbar-icon-size)' as const
export const STATUSBAR_ICON_SHELL_CLASS =
  'inline-flex size-[length:var(--statusbar-icon-size)] shrink-0 items-center justify-center overflow-hidden' as const
export const STATUSBAR_ICON_CLASS =
  'block size-[length:var(--statusbar-icon-size)] shrink-0 [&_svg]:block [&_svg]:size-[length:var(--statusbar-icon-size)]' as const

export const STATUSBAR_TEXT_CLASS =
  'text-micro leading-none tabular-nums text-(--statusbar-text)' as const

export const STATUSBAR_DETAIL_CLASS =
  'text-micro leading-none tabular-nums text-(--statusbar-detail-text)' as const

/** Square hit target aligned to row height — avoids 28px-wide targets with tiny glyphs. */
export const STATUSBAR_ICON_ONLY_CLASS =
  'inline-flex h-(--statusbar-item-height) min-w-(--statusbar-item-height) shrink-0 items-center justify-center gap-0 px-0' as const

/** Icon + short numeric badge (subagents running/failed). */
export const STATUSBAR_ICON_BADGE_CLASS = cn(
  STATUSBAR_ICON_ONLY_CLASS,
  'min-w-0 gap-1 px-1.5'
)

// Interactive statusbar items (button / link / menu trigger). The 'text'
// variant intentionally omits hover/transition/disabled.
export const STATUSBAR_ACTION_CLASS = cn(
  'inline-flex h-(--statusbar-item-height) max-h-(--statusbar-item-height) items-center gap-1 rounded-[var(--overlay-control-radius)] px-1.5',
  STATUSBAR_TEXT_CLASS,
  'transition-colors hover:bg-(--statusbar-hover-bg) hover:text-(--statusbar-hover-text) disabled:cursor-default disabled:opacity-45'
)

export const STATUSBAR_TEXT_ROW_CLASS = cn(
  'inline-flex h-(--statusbar-item-height) max-h-(--statusbar-item-height) items-center gap-1 px-1.5',
  STATUSBAR_TEXT_CLASS
)

const STATUSBAR_ITEM_ATTRS = { 'data-statusbar-item': '' } as const

export interface StatusbarMenuItem {
  id: string
  icon?: ReactNode
  label: string
  className?: string
  disabled?: boolean
  hidden?: boolean
  href?: string
  onSelect?: () => void
  title?: string
  to?: string
}

export interface StatusbarItem {
  id: string
  label?: ReactNode
  detail?: ReactNode
  icon?: ReactNode
  className?: string
  disabled?: boolean
  hidden?: boolean
  href?: string
  menuAlign?: 'center' | 'end' | 'start'
  menuClassName?: string
  // A render fn receives a `close()` to dismiss the popover from inside the content.
  menuContent?: ((close: () => void) => ReactNode) | ReactNode
  menuItems?: readonly StatusbarMenuItem[]
  onSelect?: (modifiers: StatusbarSelectModifiers) => void
  title?: string
  to?: string
  variant?: 'action' | 'link' | 'menu' | 'text'
}

export interface StatusbarSelectModifiers {
  shiftKey: boolean
}

export type StatusbarItemSide = 'left' | 'right'
export type SetStatusbarItemGroup = (id: string, items: readonly StatusbarItem[], side?: StatusbarItemSide) => void

interface StatusbarControlsProps extends ComponentProps<'footer'> {
  leftItems?: readonly StatusbarItem[]
  items?: readonly StatusbarItem[]
}

export function StatusbarControls({ className, leftItems = [], items = [], ...props }: StatusbarControlsProps) {
  const navigate = useNavigate()

  return (
    <footer
      className={cn(
        'flex h-(--statusbar-height) shrink-0 items-center bg-transparent text-(--statusbar-text) [-webkit-app-region:no-drag]',
        className
      )}
      data-slot="statusbar"
      {...props}
    >
      <div
        className={cn(
          'mx-auto grid h-(--statusbar-item-height) w-[min(var(--composer-width),calc(100%-2rem))] max-w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 overflow-hidden',
          STATUSBAR_TEXT_CLASS
        )}
      >
        {/* Left cluster: icon chrome + git branch. Stays left, truncates as a unit. */}
        <div className="flex min-w-0 items-center gap-(--statusbar-item-gap) overflow-x-clip">
          {leftItems
            .filter(item => !item.hidden)
            .map(item => (
              <StatusbarItemView item={item} key={`left:${item.id}`} navigate={navigate} />
            ))}
        </div>
        {/* Right cluster: usage, timers, toggles — pinned to the trailing edge. */}
        <div className="flex shrink-0 items-center gap-(--statusbar-item-gap) overflow-x-clip">
          {items
            .filter(item => !item.hidden)
            .map(item => (
              <StatusbarItemView item={item} key={`right:${item.id}`} navigate={navigate} />
            ))}
        </div>
      </div>
    </footer>
  )
}

const StatusbarItemView = memo(function StatusbarItemView({
  item,
  navigate
}: {
  item: StatusbarItem
  navigate: ReturnType<typeof useNavigate>
}) {
  const [menuOpen, setMenuOpen] = useState(false)

  const content = (
    <>
      {item.icon ? (
        <span className={STATUSBAR_ICON_SHELL_CLASS} data-statusbar-icon="">
          {item.icon}
        </span>
      ) : null}
      {item.label ? <span className="min-w-0 truncate leading-none">{item.label}</span> : null}
      {item.detail ? <span className={cn('shrink-0 leading-none', STATUSBAR_DETAIL_CLASS)}>{item.detail}</span> : null}
    </>
  )

  if (item.variant === 'menu' && (item.menuContent || (item.menuItems && item.menuItems.length > 0))) {
    // The `Tip` helper can't wrap a menu: its TooltipTrigger needs a DOM child,
    // but DropdownMenu's Root renders no element, so the hover listeners never
    // land on the button and the tooltip silently never shows. Compose the two
    // trigger Slots directly onto the same <button> instead (both asChild), the
    // way profile-switcher.tsx stacks Popover/ContextMenu/Tooltip triggers.
    const trigger = (
      <DropdownMenuTrigger asChild>
        <button
          {...STATUSBAR_ITEM_ATTRS}
          className={cn(STATUSBAR_ACTION_CLASS, item.className)}
          disabled={item.disabled}
          type="button"
        >
          {content}
        </button>
      </DropdownMenuTrigger>
    )

    return (
      <DropdownMenu onOpenChange={setMenuOpen} open={menuOpen}>
        {item.title ? (
          <TooltipProvider delayDuration={0}>
            <Tooltip>
              <TooltipTrigger asChild>{trigger}</TooltipTrigger>
              <TooltipContent>{item.title}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : (
          trigger
        )}
        <DropdownMenuContent
          align={item.menuAlign ?? 'start'}
          className={cn('w-56', item.menuContent && 'p-0', item.menuClassName)}
          side="top"
          sideOffset={8}
        >
          {item.menuContent
            ? typeof item.menuContent === 'function'
              ? item.menuContent(() => setMenuOpen(false))
              : item.menuContent
            : (item.menuItems ?? [])
                .filter(menuItem => !menuItem.hidden)
                .map(menuItem => (
                  <DropdownMenuItem
                    className={cn(
                      'gap-2 text-foreground focus:bg-(--chrome-action-active) [&_svg]:size-4',
                      menuItem.className
                    )}
                    disabled={menuItem.disabled}
                    key={menuItem.id}
                    onSelect={() => {
                      if (menuItem.to) {
                        navigate(menuItem.to)
                      }

                      menuItem.onSelect?.()
                    }}
                  >
                    {menuItem.href ? (
                      <a
                        className="inline-flex w-full items-center gap-2"
                        href={menuItem.href}
                        rel="noreferrer"
                        target="_blank"
                      >
                        {menuItem.icon}
                        <span className="truncate">{menuItem.label}</span>
                      </a>
                    ) : (
                      <>
                        {menuItem.icon}
                        <span className="truncate">{menuItem.label}</span>
                      </>
                    )}
                  </DropdownMenuItem>
                ))}
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  if (item.variant === 'text' && !item.onSelect && !item.to && !item.href) {
    return (
      <Tip label={item.title}>
        <div
          {...STATUSBAR_ITEM_ATTRS}
          className={cn(STATUSBAR_TEXT_ROW_CLASS, item.className)}
        >
          {content}
        </div>
      </Tip>
    )
  }

  if (item.href || item.variant === 'link') {
    return (
      <Tip label={item.title}>
        <a
          {...STATUSBAR_ITEM_ATTRS}
          className={cn(STATUSBAR_ACTION_CLASS, item.className)}
          href={item.href}
          rel="noreferrer"
          target="_blank"
        >
          {content}
        </a>
      </Tip>
    )
  }

  return (
    <Tip label={item.title}>
      <button
        {...STATUSBAR_ITEM_ATTRS}
        className={cn(STATUSBAR_ACTION_CLASS, item.className)}
        disabled={item.disabled}
        onClick={event => {
          if (item.to) {
            navigate(item.to)
          }

          item.onSelect?.({ shiftKey: event.shiftKey })
        }}
        type="button"
      >
        {content}
      </button>
    </Tip>
  )
})
