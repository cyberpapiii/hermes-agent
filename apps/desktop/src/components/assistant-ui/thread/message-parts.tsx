import {
  type TextMessagePartProps,
  type ToolCallMessagePartProps,
  useAuiState,
  useMessagePartRuntime
} from '@assistant-ui/react'
import { useStore } from '@nanostores/react'
import {
  Children,
  type ComponentProps,
  type FC,
  type PropsWithChildren,
  type ReactNode,
  useMemo,
  useRef,
  useState
} from 'react'

import { ClarifyTool } from '@/components/assistant-ui/clarify-tool'
import { MarkdownText, MarkdownTextContent } from '@/components/assistant-ui/markdown-text'
import { AggregatedIndexedToolList, FlatToolGroupSlot, ToolFallback } from '@/components/assistant-ui/tool/fallback'
import { type IndexedToolPart } from '@/components/assistant-ui/tool/fallback-model'
import { formatElapsed, useElapsedSeconds } from '@/components/chat/activity-timer'
import { ActivityTimerText } from '@/components/chat/activity-timer-text'
import { DisclosureRow } from '@/components/chat/disclosure-row'
import { GeneratedImage } from '@/components/chat/generated-image-result'
import { useI18n } from '@/i18n'
import { useEnterAnimation } from '@/lib/use-enter-animation'
import { cn } from '@/lib/utils'
import { $toolDisclosureOpen, setToolDisclosureOpen } from '@/store/tool-view'

const ImageGenerateTool: FC<ToolCallMessagePartProps> = ({ args, result }) => {
  const aspectRatio = typeof args?.aspect_ratio === 'string' ? args.aspect_ratio : undefined

  return (
    <div className="mt-1.5">
      <GeneratedImage aspectRatio={aspectRatio} result={result} />
    </div>
  )
}

const ChainToolFallback: FC<ToolCallMessagePartProps> = props => {
  // todo parts are hoisted to a dedicated panel above the message content.
  if (props.toolName === 'todo') {
    return null
  }

  if (props.toolName === 'image_generate') {
    return <ImageGenerateTool {...props} />
  }

  if (props.toolName === 'clarify') {
    return <ClarifyTool {...props} />
  }

  return <ToolFallback {...props} />
}

type ThreadMessagePart = {
  args?: unknown
  argsText?: string
  isError?: boolean
  result?: unknown
  reasoningStartedAtMs?: number
  status?: { type?: string }
  text?: string
  toolCallId?: string
  toolName?: string
  type?: string
}

type ThreadMessageSummary = {
  role?: string
}

type IndexedThreadMessagePart = {
  index: number
  part: ThreadMessagePart
}

type WorkPartGroup =
  | { kind: 'part'; item: IndexedThreadMessagePart }
  | { items: IndexedThreadMessagePart[]; kind: 'reasoning' }

type WorkDisplayUnit =
  | { items: IndexedThreadMessagePart[]; kind: 'reasoning' }
  | { item: IndexedThreadMessagePart; kind: 'text' }
  | { items: IndexedThreadMessagePart[]; kind: 'tools' }

type CompletedWorkModel = {
  displayUnits: WorkDisplayUnit[]
  firstCollapsibleToolIndex: number
  firstReasoningIndex: number
  hasCollapsibleTool: boolean
  textIndexes: Set<number>
  textValues: Set<string>
  workParts: IndexedThreadMessagePart[]
}

const completedWorkModelCache = new WeakMap<object, CompletedWorkModel>()

function isReasoningPart(part: ThreadMessagePart): boolean {
  return part.type === 'reasoning' && typeof part.text === 'string' && part.text.trim().length > 0
}

function isToolPart(part: ThreadMessagePart): boolean {
  return part.type === 'tool-call' && typeof part.toolName === 'string' && part.toolName.length > 0
}

function isCollapsibleToolPart(part: ThreadMessagePart): boolean {
  // Generated media is the user-visible result, not background work chrome.
  return isToolPart(part) && part.toolName !== 'image_generate' && part.toolName !== 'todo'
}

function isWorkPart(part: ThreadMessagePart): boolean {
  return isReasoningPart(part) || isCollapsibleToolPart(part)
}

function isTextPart(part: ThreadMessagePart): boolean {
  return part.type === 'text' && typeof part.text === 'string' && part.text.trim().length > 0
}

function completedWorkTextIndexes(parts: ThreadMessagePart[]): Set<number> {
  if (!parts.some(isWorkPart)) {
    return new Set()
  }

  const textIndexes = parts.map((part, index) => (isTextPart(part) ? index : -1)).filter(index => index >= 0)

  if (textIndexes.length <= 1) {
    return new Set()
  }

  const finalAnswerIndex = textIndexes.at(-1)

  return new Set(textIndexes.filter(index => index !== finalAnswerIndex))
}

function groupCompletedWorkParts(workParts: IndexedThreadMessagePart[]): WorkPartGroup[] {
  const groups: WorkPartGroup[] = []
  let pendingReasoning: IndexedThreadMessagePart[] = []

  const flushReasoning = () => {
    if (!pendingReasoning.length) {
      return
    }

    groups.push({ kind: 'reasoning', items: pendingReasoning })
    pendingReasoning = []
  }

  workParts.forEach(item => {
    if (isReasoningPart(item.part)) {
      pendingReasoning.push(item)

      return
    }

    flushReasoning()
    groups.push({ kind: 'part', item })
  })

  flushReasoning()

  return groups
}

function threadToolPart({ index, part }: IndexedThreadMessagePart): IndexedToolPart {
  return {
    index,
    part: {
      args: part.args,
      isError: part.isError,
      result: part.result,
      toolCallId: part.toolCallId,
      toolName: part.toolName || 'tool',
      type: 'tool-call'
    }
  }
}

function workGroupsToDisplayUnits(workGroups: WorkPartGroup[]): WorkDisplayUnit[] {
  const units: WorkDisplayUnit[] = []
  let pendingTools: IndexedThreadMessagePart[] = []

  const flushTools = () => {
    if (!pendingTools.length) {
      return
    }

    units.push({ kind: 'tools', items: pendingTools })
    pendingTools = []
  }

  workGroups.forEach(group => {
    if (group.kind === 'reasoning') {
      flushTools()
      units.push({ kind: 'reasoning', items: group.items })

      return
    }

    const { part } = group.item

    if (isTextPart(part)) {
      flushTools()
      units.push({ kind: 'text', item: group.item })

      return
    }

    if (isCollapsibleToolPart(part)) {
      pendingTools.push(group.item)
    }
  })

  flushTools()

  return units
}

function completedWorkModel(parts: ThreadMessagePart[]): CompletedWorkModel {
  const cacheKey = parts as object
  const cached = completedWorkModelCache.get(cacheKey)

  if (cached) {
    return cached
  }

  const textIndexes = completedWorkTextIndexes(parts)

  const workParts = parts
    .map((part, index) => ({ index, part }))
    .filter(({ index, part }) => isWorkPart(part) || textIndexes.has(index))

  const model: CompletedWorkModel = {
    displayUnits: workGroupsToDisplayUnits(groupCompletedWorkParts(workParts)),
    firstCollapsibleToolIndex: parts.findIndex(isCollapsibleToolPart),
    firstReasoningIndex: parts.findIndex(isReasoningPart),
    hasCollapsibleTool: parts.some(isCollapsibleToolPart),
    textIndexes,
    textValues: new Set(
      parts
        .filter((part, index) => textIndexes.has(index) && isTextPart(part))
        .map(part => (part.text || '').trim())
        .filter(Boolean)
    ),
    workParts
  }

  completedWorkModelCache.set(cacheKey, model)

  return model
}

function latestUserMessageIndex(messages: readonly ThreadMessageSummary[]): number {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === 'user') {
      return index
    }
  }

  return -1
}

function isActiveTurnMessage(
  threadRunning: boolean,
  messageIndex: number | undefined,
  messages: readonly ThreadMessageSummary[]
): boolean {
  return threadRunning && typeof messageIndex === 'number' && messageIndex > latestUserMessageIndex(messages)
}

function toolPartKey(part: ThreadMessagePart, index: number): string {
  return part.toolCallId || `${part.toolName || 'tool'}:${index}`
}

function noopToolAction(_payload: unknown): void {}

function toolArgsText(part: ThreadMessagePart): string {
  if (typeof part.argsText === 'string') {
    return part.argsText
  }

  try {
    return JSON.stringify(part.args ?? {})
  } catch {
    return ''
  }
}

function toolArgs(value: unknown): ToolCallMessagePartProps['args'] {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as ToolCallMessagePartProps['args']) : {}
}

function toolStatus(part: ThreadMessagePart): ToolCallMessagePartProps['status'] {
  return part.status?.type ? (part.status as ToolCallMessagePartProps['status']) : { type: 'complete' }
}

const ThinkingDisclosure: FC<{
  children: ReactNode | (() => ReactNode)
  label?: 'thinking' | 'worked'
  messageRunning?: boolean
  pending?: boolean
  persistKey?: string
  startedAtMs?: number
  timerKey?: string
}> = ({
  children,
  label = 'thinking',
  messageRunning = false,
  pending = false,
  persistKey,
  startedAtMs,
  timerKey
}) => {
  const { t } = useI18n()
  // `null` = no explicit user toggle yet, defer to the streaming default.
  // The default is "auto-open while streaming, auto-collapse when done" so
  // reasoning surfaces a live preview without manual interaction. The first
  // explicit toggle wins from then on.
  const [userOpen, setUserOpen] = useState<boolean | null>(null)
  const persistedOpen = useStore($toolDisclosureOpen(persistKey || ''))
  const elapsed = useElapsedSeconds(pending, timerKey, startedAtMs)
  const enterRef = useEnterAnimation(messageRunning, timerKey)
  const wasPending = useRef(pending)

  if (pending) {
    wasPending.current = true
  }

  const open = userOpen ?? (persistKey ? persistedOpen : undefined) ?? pending

  const labelText =
    label === 'worked'
      ? t.assistant.thread.worked
      : pending
        ? t.assistant.thread.thinking
        : wasPending.current
          ? t.assistant.thread.thoughtFor(formatElapsed(elapsed))
          : t.assistant.thread.thought

  const toggle = () => {
    const next = !open

    setUserOpen(next)

    if (persistKey) {
      setToolDisclosureOpen(persistKey, next)
    }
  }

  return (
    <div className="text-tool text-(--ui-text-tertiary)" data-slot="aui_thinking-disclosure" ref={enterRef}>
      <DisclosureRow onToggle={toggle} open={open}>
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span
            className={cn(
              'text-tool font-medium leading-(--conversation-line-height) text-(--ui-text-secondary)',
              pending && 'shimmer text-foreground/55'
            )}
          >
            {labelText}
          </span>
          {pending && (
            <ActivityTimerText className="text-caption tabular-nums text-(--ui-text-tertiary)" seconds={elapsed} />
          )}
        </span>
      </DisclosureRow>
      {open && (
        <div className="mt-0.5 w-full min-w-0 max-w-full overflow-hidden wrap-anywhere pb-1">
          {typeof children === 'function' ? children() : children}
        </div>
      )}
    </div>
  )
}

// Self-gate "Thinking…" on this message's own reasoning parts. Reading
// `thread.isRunning` directly would flicker shimmer/timer on every old
// assistant whenever the external-store runtime clears+reimports its
// repository (one ref-identity bump per streaming delta).
const ReasoningAccordionGroup: FC<{ children?: ReactNode; endIndex: number; startIndex: number }> = ({
  children,
  endIndex,
  startIndex
}) => {
  const messageId = useAuiState(s => s.message.id)
  const messageRunning = useAuiState(s => s.message.status?.type === 'running')

  const activeTurnMessage = useAuiState(s =>
    isActiveTurnMessage(s.thread.isRunning, s.message.index, s.thread.messages as readonly ThreadMessageSummary[])
  )

  const hasCompletedToolWork = useAuiState(
    s =>
      s.message.status?.type !== 'running' &&
      !isActiveTurnMessage(s.thread.isRunning, s.message.index, s.thread.messages as readonly ThreadMessageSummary[]) &&
      completedWorkModel(s.message.parts as ThreadMessagePart[]).hasCollapsibleTool
  )

  const hasCompletedWorkText = useAuiState(
    s =>
      s.message.status?.type !== 'running' &&
      !isActiveTurnMessage(s.thread.isRunning, s.message.index, s.thread.messages as readonly ThreadMessageSummary[]) &&
      completedWorkModel(s.message.parts as ThreadMessagePart[]).textIndexes.size > 0
  )

  const firstReasoningIndex = useAuiState(
    s => completedWorkModel(s.message.parts as ThreadMessagePart[]).firstReasoningIndex
  )

  const partPending = useAuiState(
    s =>
      s.thread.isRunning &&
      s.message.status?.type === 'running' &&
      s.message.parts
        .slice(Math.max(0, startIndex), endIndex + 1)
        .some(p => p?.type === 'reasoning' && p.status?.type !== 'complete')
  )

  const pending = partPending || (!messageRunning && activeTurnMessage)

  // A reasoning group with no actual text is pure noise — drop the whole
  // "Thinking" disclosure rather than leave an empty header eating a row. This
  // applies live too: encrypted/spinner-coerced reasoning (Opus reasoning max)
  // never carries visible text, and the bottom-of-thread loader already signals
  // "thinking", so an empty header is never wanted. Real reasoning surfaces the
  // instant its first token lands.
  const hasContent = useAuiState(s =>
    s.message.parts
      .slice(Math.max(0, startIndex), endIndex + 1)
      .some(p => p?.type === 'reasoning' && typeof p.text === 'string' && p.text.trim().length > 0)
  )

  const startedAtMs = useAuiState(s => {
    const starts = s.message.parts
      .slice(Math.max(0, startIndex), endIndex + 1)
      .map(part => (part as ThreadMessagePart).reasoningStartedAtMs)
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))

    return starts.length ? Math.min(...starts) : undefined
  })

  if (!hasContent) {
    return null
  }

  if (!pending && hasCompletedToolWork) {
    return null
  }

  if (!pending && hasCompletedWorkText) {
    return startIndex === firstReasoningIndex ? <CompletedWorkDisclosure /> : null
  }

  return (
    <ThinkingDisclosure
      messageRunning={messageRunning}
      pending={pending}
      startedAtMs={startedAtMs}
      timerKey={`reasoning:${messageId}:${startIndex}-${endIndex}`}
    >
      {children}
    </ThinkingDisclosure>
  )
}

const ReasoningTextPart: FC<{ text: string; status?: { type: string } }> = ({ text, status }) => {
  const displayText = text.trimStart()
  const messageRunning = useAuiState(s => s.message.status?.type === 'running')
  const isRunning = status?.type === 'running' || messageRunning

  return (
    <MarkdownTextContent
      containerClassName="text-xs leading-snug text-muted-foreground/85"
      containerProps={{ 'data-slot': 'aui_reasoning-text' } as ComponentProps<'div'>}
      isRunning={isRunning}
      smooth={false}
      text={displayText}
    />
  )
}

const CompletedReasoningDisclosure: FC<{ parts: IndexedThreadMessagePart[] }> = ({ parts }) => {
  const { t } = useI18n()
  const messageId = useAuiState(s => s.message.id)
  const disclosureId = `work-reasoning:${messageId}:${parts[0]?.index ?? 0}`
  const open = useStore($toolDisclosureOpen(disclosureId)) ?? false

  if (!parts.length) {
    return null
  }

  return (
    <div
      className="min-w-0 max-w-full overflow-hidden text-tool text-(--ui-text-tertiary)"
      data-slot="aui_work-reasoning-disclosure"
    >
      <DisclosureRow onToggle={() => setToolDisclosureOpen(disclosureId, !open)} open={open}>
        <span className="text-tool font-medium leading-(--conversation-line-height) text-(--ui-text-secondary)">
          {t.assistant.thread.thought}
        </span>
      </DisclosureRow>
      {open && (
        <div className="mt-0.5 grid min-w-0 max-w-full gap-(--tool-row-gap) overflow-hidden wrap-anywhere pb-1">
          {parts.map(({ index, part }) => (
            <ReasoningTextPart key={`reasoning:${index}`} status={{ type: 'complete' }} text={part.text || ''} />
          ))}
        </div>
      )}
    </div>
  )
}

const CompletedWorkDisclosure: FC = () => {
  const messageId = useAuiState(s => s.message.id)
  const parts = useAuiState(s => s.message.parts as ThreadMessagePart[])
  const { displayUnits, workParts } = useMemo(() => completedWorkModel(parts), [parts])

  if (!workParts.length) {
    return null
  }

  return (
    <ThinkingDisclosure label="worked" persistKey={`work:${messageId}`} timerKey={`work:${messageId}`}>
      {() => (
        <div className="grid min-w-0 max-w-full gap-(--tool-row-gap) overflow-hidden" data-slot="worked-block">
          {displayUnits.map(unit => {
            if (unit.kind === 'reasoning') {
              return (
                <CompletedReasoningDisclosure key={`reasoning-group:${unit.items[0]?.index ?? 0}`} parts={unit.items} />
              )
            }

            if (unit.kind === 'text') {
              const { index, part } = unit.item

              return (
                <MarkdownTextContent
                  containerClassName="text-xs leading-snug text-muted-foreground/85"
                  containerProps={{ 'data-slot': 'aui_work-text' } as ComponentProps<'div'>}
                  isRunning={false}
                  key={`text:${index}`}
                  smooth={false}
                  text={part.text || ''}
                />
              )
            }

            const indexedTools = unit.items.map(threadToolPart)

            return <AggregatedIndexedToolList items={indexedTools} key={`tools:${unit.items[0]?.index ?? 0}`} />
          })}
        </div>
      )}
    </ThinkingDisclosure>
  )
}

function completedWorkTextValues(parts: ThreadMessagePart[]): Set<string> {
  return completedWorkModel(parts).textValues
}

const ChainTextPart: FC<TextMessagePartProps> = ({ text }) => {
  const partRuntime = useMessagePartRuntime({ optional: true })
  const messagePartSelector = partRuntime?.path.messagePartSelector
  const partIndex = messagePartSelector?.type === 'index' ? messagePartSelector.index : -1

  const collapseIntoWorked = useAuiState(s => {
    if (
      s.message.status?.type === 'running' ||
      isActiveTurnMessage(s.thread.isRunning, s.message.index, s.thread.messages as readonly ThreadMessageSummary[])
    ) {
      return false
    }

    const parts = s.message.parts as ThreadMessagePart[]

    if (partIndex >= 0) {
      return completedWorkModel(parts).textIndexes.has(partIndex)
    }

    return completedWorkTextValues(parts).has(text.trim())
  })

  if (collapseIntoWorked) {
    return null
  }

  return <MarkdownText />
}

const ChainToolGroupSlot: FC<PropsWithChildren<{ endIndex: number; startIndex: number }>> = ({
  children,
  endIndex,
  startIndex
}) => {
  const messageRunning = useAuiState(s => s.message.status?.type === 'running')

  const activeTurnMessage = useAuiState(s =>
    isActiveTurnMessage(s.thread.isRunning, s.message.index, s.thread.messages as readonly ThreadMessageSummary[])
  )

  const firstToolIndex = useAuiState(
    s => completedWorkModel(s.message.parts as ThreadMessagePart[]).firstCollapsibleToolIndex
  )

  const parts = useAuiState(s => s.message.parts as ThreadMessagePart[])
  const groupParts = parts.slice(Math.max(0, startIndex), endIndex + 1)
  const groupHasCollapsibleWork = groupParts.some(isCollapsibleToolPart)

  const passthroughChildren = Children.toArray(children).filter(
    (_child, offset) => !isCollapsibleToolPart(groupParts[offset] || {})
  )

  if (messageRunning || activeTurnMessage) {
    return (
      <FlatToolGroupSlot endIndex={endIndex} startIndex={startIndex}>
        {children}
      </FlatToolGroupSlot>
    )
  }

  if (!groupHasCollapsibleWork) {
    return (
      <FlatToolGroupSlot endIndex={endIndex} startIndex={startIndex}>
        {children}
      </FlatToolGroupSlot>
    )
  }

  const ownsCompletedWork = firstToolIndex >= startIndex && firstToolIndex <= endIndex

  return (
    <>
      {ownsCompletedWork && <CompletedWorkDisclosure />}
      {passthroughChildren.length > 0 && (
        <FlatToolGroupSlot endIndex={endIndex} startIndex={startIndex}>
          {passthroughChildren}
        </FlatToolGroupSlot>
      )}
    </>
  )
}

// Module-level constant so the `components` prop on `MessagePrimitive.Parts`
// has a stable identity across renders. Without this every AssistantMessage
// render would create a fresh `components` object, invalidating the memo on
// `MessagePrimitivePartByIndex` and forcing every tool/reasoning child to
// re-render on every streaming delta. Memo invalidation alone doesn't
// remount, but combined with the previous ToolFallback group-swap it was a
// big chunk of the per-delta work.
export const MESSAGE_PARTS_COMPONENTS = {
  Reasoning: ReasoningTextPart,
  ReasoningGroup: ReasoningAccordionGroup,
  Text: ChainTextPart,
  ToolGroup: ChainToolGroupSlot,
  tools: { Fallback: ChainToolFallback }
} as const
