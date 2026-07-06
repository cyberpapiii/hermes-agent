import { useStore } from '@nanostores/react'
import { useState } from 'react'

import { ModelMenuCloseContext } from '@/app/shell/model-menu-panel'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { GlyphSpinner } from '@/components/ui/glyph-spinner'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { ChevronDown, Zap } from '@/lib/icons'
import { displayModelName, isFastModelSession, reasoningEffortDisplayLabel } from '@/lib/model-status-label'
import { controlRadiusClass } from '@/components/ui/control-surface'
import { cn } from '@/lib/utils'
import {
  $currentFastMode,
  $currentModel,
  $currentProvider,
  $currentReasoningEffort,
  setModelPickerOpen
} from '@/store/session'

import type { ChatBarState } from './types'

const PILL = cn(
  'inline-flex h-(--composer-control-size) max-w-44 shrink-0 items-center justify-center gap-1 px-1.5',
  controlRadiusClass,
  'hover:bg-(--chrome-action-hover)'
)

const PILL_TEXT = 'text-sm font-normal leading-[length:var(--ui-chrome-line-height)]'
const PILL_MODEL = cn(PILL_TEXT, 'truncate text-foreground')
const PILL_EFFORT = cn(PILL_TEXT, 'shrink-0 text-(--ui-text-tertiary)')

/**
 * Composer model selector — the relocated status-bar pill. Reuses the live
 * `model.options` dropdown (`modelMenuContent`) verbatim; falls back to the
 * full picker when the gateway is closed and no live menu exists.
 */
export function ModelPill({
  compact = false,
  disabled,
  model
}: {
  compact?: boolean
  disabled: boolean
  model: ChatBarState['model']
}) {
  const copy = useI18n().t.shell.statusbar
  const currentModel = useStore($currentModel)
  const currentProvider = useStore($currentProvider)
  const fastMode = useStore($currentFastMode)
  const reasoningEffort = useStore($currentReasoningEffort)
  const [open, setOpen] = useState(false)

  // The model resolves a beat after the gateway/session comes up. Rather than
  // flash a literal "No model", show a quiet loader (inherits the pill text
  // color at half opacity) until a model lands.
  const isFast = isFastModelSession(currentModel, fastMode)
  const modelName = displayModelName(currentModel)
  const effortLabel = reasoningEffortDisplayLabel(reasoningEffort ?? '') || 'Medium'

  const label = compact ? (
    <ChevronDown className="size-3.5 shrink-0 text-(--ui-text-tertiary) opacity-70" />
  ) : (
    <>
      {currentModel.trim() ? (
        <span className="flex min-w-0 items-center gap-1.5">
          {isFast ? (
            <Zap aria-hidden className="size-3 shrink-0 text-(--ui-text-tertiary) opacity-70" />
          ) : null}
          <span className={PILL_MODEL}>{modelName}</span>
          <span className={PILL_EFFORT}>{effortLabel}</span>
        </span>
      ) : (
        <GlyphSpinner className="opacity-50" spinner="braille" />
      )}
      <ChevronDown className="size-3 shrink-0 text-(--ui-text-tertiary) opacity-70" />
    </>
  )

  // Compact (floating composer): a snug square holding just the chevron — no pill
  // padding, sized to match the other composer icon buttons.
  const pillClass = compact
    ? cn(
        cn('size-(--composer-control-size) shrink-0 justify-center gap-0 p-0', controlRadiusClass),
        'text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground'
      )
    : PILL

  const title = currentProvider ? copy.modelTitle(currentProvider, currentModel || copy.modelNone) : copy.switchModel

  if (!model.modelMenuContent) {
    return (
      <Tip label={copy.openModelPicker} side="top">
        <Button
          aria-label={copy.openModelPicker}
          className={pillClass}
          disabled={disabled}
          onClick={() => setModelPickerOpen(true)}
          size="inline"
          type="button"
          variant="ghost"
        >
          {label}
        </Button>
      </Tip>
    )
  }

  return (
    <DropdownMenu onOpenChange={setOpen} open={open}>
      <Tip label={title} side="top">
        <DropdownMenuTrigger asChild>
          <Button
            aria-label={title}
            className={pillClass}
            disabled={disabled}
            size="inline"
            type="button"
            variant="ghost"
          >
            {label}
          </Button>
        </DropdownMenuTrigger>
      </Tip>
      <DropdownMenuContent align="end" className="w-64 p-0" side="top" sideOffset={8}>
        <ModelMenuCloseContext.Provider value={() => setOpen(false)}>
          {model.modelMenuContent}
        </ModelMenuCloseContext.Provider>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
