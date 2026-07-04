import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

/**
 * Shared control chrome — radius, motion, and hover/active fills for compact
 * affordances (icon buttons, ghost buttons, tabs, kebab menus). Full-width
 * list rows use `list-row.ts` instead.
 */
export const controlRadiusClass = 'rounded-[var(--overlay-control-radius)]' as const

const CONTROL_MOTION = 'transition-colors duration-100 ease-out hover:transition-none' as const

export const controlSurfaceVariants = cva(CONTROL_MOTION, {
  variants: {
    active: {
      true: 'bg-(--chrome-action-active) text-foreground',
      false: 'hover:bg-(--chrome-action-hover) hover:text-foreground'
    }
  },
  defaultVariants: {
    active: false
  }
})

export const iconButtonVariants = cva(
  cn('grid shrink-0 place-items-center bg-transparent', controlRadiusClass, CONTROL_MOTION),
  {
    variants: {
      size: {
        xs: 'size-5 [&_svg]:size-3',
        sm: 'size-6 [&_svg]:size-3.5',
        md: 'size-7 [&_svg]:size-3.5',
        lg: 'size-8 [&_svg]:size-4'
      },
      active: {
        true: 'bg-(--chrome-action-active) text-foreground',
        false: 'text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground'
      },
      reveal: {
        true: 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100',
        false: ''
      }
    },
    defaultVariants: {
      size: 'sm',
      active: false,
      reveal: false
    }
  }
)

export type ControlSurfaceVariantProps = VariantProps<typeof controlSurfaceVariants>
export type IconButtonVariantProps = VariantProps<typeof iconButtonVariants>

/** Composer / toolbar icon shell — radius + compact hover in one import. */
export const composerIconButtonClass = cn(
  'inline-flex size-(--composer-control-size) shrink-0 items-center justify-center p-0',
  controlRadiusClass,
  'text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground'
)
