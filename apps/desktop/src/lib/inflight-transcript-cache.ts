import { type ChatMessage, chatMessageText } from '@/lib/chat-messages'
import { readKey, writeKey } from '@/lib/storage'

const STORAGE_PREFIX = 'hermes.desktop.inflight-transcript.v1.'
const MAX_AGE_MS = 12 * 60 * 60 * 1000
const MAX_CHECKPOINT_CHARS = 750_000
const WRITE_DELAY_MS = 500

export type InflightTranscriptCheckpoint = {
  messages: ChatMessage[]
  storedSessionId: string
  updatedAt: number
  version: 1
}

type PendingInflightTranscriptCheckpoint = Omit<InflightTranscriptCheckpoint, 'messages'> & {
  messages: readonly ChatMessage[]
}

const pendingWrites = new Map<string, PendingInflightTranscriptCheckpoint>()
const clearedCheckpoints = new Set<string>()
let flushTimer: number | null = null

function storageKey(storedSessionId: string): string {
  return `${STORAGE_PREFIX}${encodeURIComponent(storedSessionId)}`
}

function activeTurnTail(messages: readonly ChatMessage[]): ChatMessage[] {
  let userIndex = -1

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === 'user' && !messages[index]?.hidden) {
      userIndex = index

      break
    }
  }

  if (userIndex < 0) {
    const assistant = [...messages].reverse().find(message => message.role === 'assistant' && !message.hidden)

    return assistant ? [assistant] : []
  }

  return messages.slice(userIndex).filter(message => !message.hidden)
}

function parseCheckpoint(raw: string | null, storedSessionId: string): InflightTranscriptCheckpoint | null {
  if (!raw) {
    return null
  }

  try {
    const value = JSON.parse(raw) as Partial<InflightTranscriptCheckpoint>

    if (
      value.version !== 1 ||
      value.storedSessionId !== storedSessionId ||
      typeof value.updatedAt !== 'number' ||
      !Array.isArray(value.messages)
    ) {
      return null
    }

    return value as InflightTranscriptCheckpoint
  } catch {
    return null
  }
}

function truncateString(value: string, limit: number): string {
  return value.length <= limit ? value : `${value.slice(0, limit)}\n… [checkpoint truncated]`
}

function compactUnknown(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') {
    return truncateString(value, 8_000)
  }

  if (value === null || typeof value !== 'object' || depth >= 5) {
    return value
  }

  if (Array.isArray(value)) {
    return value.slice(0, 256).map(item => compactUnknown(item, depth + 1))
  }

  return Object.fromEntries(
    Object.entries(value)
      .slice(0, 64)
      .map(([key, item]) => [key, compactUnknown(item, depth + 1)])
  )
}

function compactCheckpoint(checkpoint: InflightTranscriptCheckpoint): InflightTranscriptCheckpoint {
  return {
    ...checkpoint,
    messages: checkpoint.messages.map(message => ({
      ...message,
      parts: message.parts.map(part => {
        if (part.type === 'text' || part.type === 'reasoning') {
          return { ...part, text: truncateString(part.text, 64_000) }
        }

        if (part.type === 'tool-call') {
          return {
            ...part,
            args: compactUnknown(part.args),
            argsText: truncateString(part.argsText ?? '', 16_000),
            result: compactUnknown(part.result)
          }
        }

        return compactUnknown(part) as typeof part
      }) as ChatMessage['parts']
    }))
  }
}

function minimalCheckpoint(checkpoint: InflightTranscriptCheckpoint): InflightTranscriptCheckpoint {
  return {
    ...checkpoint,
    messages: checkpoint.messages.map(message => ({
      ...message,
      parts: message.parts.map(part => {
        if (part.type === 'text' || part.type === 'reasoning') {
          return { ...part, text: truncateString(part.text, 16_000) }
        }

        if (part.type === 'tool-call') {
          const result = part.result && typeof part.result === 'object' ? (part.result as Record<string, unknown>) : {}

          return {
            type: 'tool-call' as const,
            toolCallId: part.toolCallId,
            toolName: part.toolName,
            args: compactUnknown(part.args),
            argsText: truncateString(part.argsText ?? '', 4_000),
            isError: part.isError,
            result: compactUnknown({
              duration_s: result.duration_s,
              error: result.error,
              message: result.message,
              preview: result.preview,
              summary: result.summary,
              todos: result.todos
            })
          }
        }

        return compactUnknown(part) as typeof part
      }) as ChatMessage['parts']
    }))
  }
}

function serializeCheckpoint(checkpoint: InflightTranscriptCheckpoint): string | null {
  try {
    const compact = JSON.stringify(compactCheckpoint(checkpoint))

    if (compact.length <= MAX_CHECKPOINT_CHARS) {
      return compact
    }

    const minimal = JSON.stringify(minimalCheckpoint(checkpoint))

    return minimal.length <= MAX_CHECKPOINT_CHARS ? minimal : null
  } catch {
    return null
  }
}

function writeCheckpoint(checkpoint: InflightTranscriptCheckpoint): void {
  const serialized = serializeCheckpoint(checkpoint)

  if (serialized) {
    writeKey(storageKey(checkpoint.storedSessionId), serialized)
    clearedCheckpoints.delete(checkpoint.storedSessionId)
  } else {
    // Never leave an older active-turn snapshot behind when the newer turn is
    // too large to represent safely. A stale same-prompt checkpoint is worse
    // than no recovery data because it can look valid after reconnect.
    removeStoredCheckpoint(checkpoint.storedSessionId)
  }
}

function removeStoredCheckpoint(storedSessionId: string): void {
  if (clearedCheckpoints.has(storedSessionId)) {
    return
  }

  writeKey(storageKey(storedSessionId), null)
  clearedCheckpoints.add(storedSessionId)
}

function materializeCheckpoint(
  checkpoint: PendingInflightTranscriptCheckpoint
): InflightTranscriptCheckpoint | null {
  const messages = activeTurnTail(checkpoint.messages)

  return messages.length ? { ...checkpoint, messages } : null
}

export function checkpointInflightTranscript(storedSessionId: null | string, messages: readonly ChatMessage[]): void {
  if (!storedSessionId) {
    return
  }

  pendingWrites.set(storedSessionId, {
    // Keep the immutable state reference here. Extracting/copying the active
    // tail on every token update is avoidable O(turn length) work; materialize
    // once at the coalesced persistence boundary instead.
    messages,
    storedSessionId,
    updatedAt: Date.now(),
    version: 1
  })
  clearedCheckpoints.delete(storedSessionId)

  if (flushTimer !== null || typeof window === 'undefined') {
    return
  }

  flushTimer = window.setTimeout(() => {
    flushTimer = null
    flushInflightTranscriptCheckpoints()
  }, WRITE_DELAY_MS)
}

export function flushInflightTranscriptCheckpoints(): void {
  if (flushTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(flushTimer)
    flushTimer = null
  }

  for (const pending of pendingWrites.values()) {
    const checkpoint = materializeCheckpoint(pending)

    if (checkpoint) {
      writeCheckpoint(checkpoint)
    } else {
      removeStoredCheckpoint(pending.storedSessionId)
    }
  }

  pendingWrites.clear()
}

export function clearInflightTranscriptCheckpoint(storedSessionId: null | string): void {
  if (!storedSessionId) {
    return
  }

  pendingWrites.delete(storedSessionId)
  removeStoredCheckpoint(storedSessionId)

  if (!pendingWrites.size && flushTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(flushTimer)
    flushTimer = null
  }
}

export function readInflightTranscriptCheckpoint(
  storedSessionId: string,
  expectedUserText = '',
  now = Date.now()
): InflightTranscriptCheckpoint | null {
  const pending = pendingWrites.get(storedSessionId)

  const checkpoint = pending
    ? materializeCheckpoint(pending)
    : parseCheckpoint(readKey(storageKey(storedSessionId)), storedSessionId)

  if (!checkpoint || now - checkpoint.updatedAt > MAX_AGE_MS || checkpoint.updatedAt > now + 60_000) {
    clearInflightTranscriptCheckpoint(storedSessionId)

    return null
  }

  const expected = expectedUserText.replace(/\s+/g, ' ').trim()

  if (expected) {
    const user = checkpoint.messages.find(message => message.role === 'user')
    const actual = user ? chatMessageText(user).replace(/\s+/g, ' ').trim() : ''

    if (actual !== expected) {
      clearInflightTranscriptCheckpoint(storedSessionId)

      return null
    }
  }

  return checkpoint
}

export function __resetInflightTranscriptCacheForTests(): void {
  pendingWrites.clear()
  clearedCheckpoints.clear()

  if (flushTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(flushTimer)
  }

  flushTimer = null
}
