import { cva, type VariantProps } from 'class-variance-authority'

import { controlRadiusClass } from '@/components/ui/control-surface'
import { cn } from '@/lib/utils'

/**
 * Interaction fills for full-width list / nav rows (sessions, settings nav,
 * overlay sidebars, selectable lists). Pair with layout at the call site or use
 * `listRowButtonVariants` / Button `listRow`.
 *
 * Do not use for compact icon buttons — those stay on `--chrome-action-hover`.
 */
const LIST_ROW_MOTION = 'transition-colors duration-100 ease-out hover:transition-none' as const

const LIST_ROW_BUTTON_BASE = [
  LIST_ROW_MOTION,
  'flex w-full items-center justify-start gap-2',
  controlRadiusClass,
  'border border-transparent bg-transparent text-left',
  '[-webkit-app-region:no-drag]'
].join(' ')

export const listRowSurfaceVariants = cva(cn(LIST_ROW_MOTION, controlRadiusClass), {
  variants: {
    active: {
      true: 'bg-(--chrome-row-active)',
      false: 'hover:bg-(--chrome-row-hover)'
    }
  },
  defaultVariants: {
    active: false
  }
})

export const listRowButtonVariants = cva(LIST_ROW_BUTTON_BASE, {
  variants: {
    active: {
      true: 'bg-(--chrome-row-active) text-foreground',
      false: 'text-(--ui-text-secondary) hover:bg-(--chrome-row-hover) hover:text-foreground'
    },
    size: {
      sm: 'h-7 px-2 text-chrome font-medium',
      md: 'min-h-[1.625rem] px-2 py-0.5 text-chrome'
    }
  },
  defaultVariants: {
    active: false,
    size: 'sm'
  }
})

export type ListRowSurfaceVariantProps = VariantProps<typeof listRowSurfaceVariants>
export type ListRowButtonVariantProps = VariantProps<typeof listRowButtonVariants>

/** Button `listRow` variant — active via `data-active={true}` on the element. */
export const LIST_ROW_BUTTON_NAV =
  `${LIST_ROW_BUTTON_BASE} h-7 px-2 text-chrome font-medium text-(--ui-text-secondary) hover:bg-(--chrome-row-hover) hover:text-foreground data-[active=true]:bg-(--chrome-row-active) data-[active=true]:text-foreground` as const
