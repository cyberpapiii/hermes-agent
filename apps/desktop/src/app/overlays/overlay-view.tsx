import { type AnimationEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { translateNow } from '@/i18n'
import { triggerHaptic } from '@/lib/haptics'
import { cn } from '@/lib/utils'

/** Keep in sync with `--overlay-view-backdrop-exit-ms` in styles.css. */
export const OVERLAY_VIEW_EXIT_MS = 240

interface OverlayViewProps {
  children: ReactNode
  /** Fires after the exit animation finishes (or immediately when motion is reduced). */
  onClose: () => void
  closeLabel?: string
  contentClassName?: string
  headerContent?: ReactNode
  rootClassName?: string
}

export function OverlayView({
  children,
  onClose,
  closeLabel = translateNow('common.close'),
  contentClassName,
  headerContent,
  rootClassName
}: OverlayViewProps) {
  const [state, setState] = useState<'open' | 'closing'>('open')
  const closingRef = useRef(false)
  const closedRef = useRef(false)

  const finishClose = useCallback(() => {
    if (closedRef.current) {
      return
    }

    closedRef.current = true
    onClose()
  }, [onClose])

  const requestClose = useCallback(() => {
    if (closingRef.current) {
      return
    }

    closingRef.current = true
    triggerHaptic('close')

    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finishClose()

      return
    }

    setState('closing')
  }, [finishClose])

  const handleBackdropAnimationEnd = useCallback(
    (event: AnimationEvent<HTMLDivElement>) => {
      if (state !== 'closing' || event.target !== event.currentTarget) {
        return
      }

      if (!event.animationName.includes('overlay-view-backdrop-exit')) {
        return
      }

      finishClose()
    },
    [finishClose, state]
  )

  // Esc dismisses every OverlayView-based overlay. Nested Radix dialogs
  // stop propagation themselves, so opening (e.g.) the model picker inside
  // Settings still closes the picker first instead of the underlying overlay.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) {
        return
      }

      event.preventDefault()
      requestClose()
    }

    window.addEventListener('keydown', onKeyDown)

    return () => window.removeEventListener('keydown', onKeyDown)
  }, [requestClose])

  // Fallback if animationend never fires (older engines, interrupted animations).
  useEffect(() => {
    if (state !== 'closing') {
      return
    }

    const timer = window.setTimeout(finishClose, OVERLAY_VIEW_EXIT_MS + 40)

    return () => window.clearTimeout(timer)
  }, [finishClose, state])

  return (
    <div
      className={cn(
        'fixed inset-0 z-50',
        // Equidistant inset on every side. The top value is driven by the
        // titlebar height so the card clears the OS traffic-lights vertically;
        // since the card top already sits below them, the left needs no extra
        // inset — keeping all sides equal so the card is ~full-width at any size.
        'p-[calc(var(--titlebar-height)+0.625rem)]',
        'sm:p-[calc(var(--titlebar-height)+0.875rem)]',
        state === 'closing' && 'pointer-events-none'
      )}
      data-slot="overlay-view-backdrop"
      data-state={state}
      onAnimationEnd={handleBackdropAnimationEnd}
      onClick={event => {
        if (event.target === event.currentTarget) {
          requestClose()
        }
      }}
      role="presentation"
    >
      <div
        className={cn(
          'relative flex h-full min-h-0 flex-col overflow-hidden rounded-[var(--message-surface-radius)] border border-transparent bg-(--ui-chat-surface-background) shadow-[var(--shadow-message-surface)]',
          rootClassName
        )}
        data-slot="overlay-view-panel"
        data-state={state}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[calc(var(--titlebar-height)+0.1875rem)] [-webkit-app-region:drag]">
          {headerContent && (
            <div className="pointer-events-auto absolute left-1/2 top-[calc(0.5rem+var(--titlebar-height)/2)] -translate-x-1/2 -translate-y-1/2 [-webkit-app-region:no-drag]">
              {headerContent}
            </div>
          )}

          <Button
            aria-label={closeLabel}
            className="pointer-events-auto absolute right-3 top-[calc(0.1875rem+var(--titlebar-height)/2)] -translate-y-1/2 text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground [-webkit-app-region:no-drag]"
            disabled={state === 'closing'}
            onClick={requestClose}
            size="icon-titlebar"
            variant="ghost"
          >
            <Codicon name="close" size="1rem" />
          </Button>
        </div>

        {/* No top padding here: the split-layout columns own their own
            titlebar clearance so their backgrounds run flush to the card top
            (otherwise the card surface shows as a gap above the sidebar). */}
        <div className={cn('min-h-0 flex flex-1 flex-col', contentClassName)}>{children}</div>
      </div>
    </div>
  )
}

/** Spinner while a lazy overlay chunk loads — render inside OverlayView only. */
export function OverlayContentLoading() {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center">
      <Codicon className="animate-spin text-muted-foreground/60" name="loading~spin" size="1.25rem" />
    </div>
  )
}
