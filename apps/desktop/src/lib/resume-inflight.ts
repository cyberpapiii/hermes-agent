import {
  appendAssistantTextPart,
  appendReasoningPart,
  assistantTextPart,
  type ChatMessage,
  type ChatMessagePart,
  chatMessageText,
  textPart
} from '@/lib/chat-messages'

/** Mid-turn snapshot returned by `session.resume` / `session.activate`. */
export type SessionInflightTurn = {
  assistant?: string
  streaming?: boolean
  user?: string
}

export type ResumeTurnFields = {
  inflight?: null | SessionInflightTurn
  running?: boolean
  status?: string
}

/** Match the Ink TUI: treat working/waiting status as an active turn too. */
export function isResumeTurnActive(resumed: ResumeTurnFields): boolean {
  return Boolean(
    resumed.running ||
      resumed.inflight?.streaming ||
      resumed.status === 'streaming' ||
      resumed.status === 'working' ||
      resumed.status === 'waiting'
  )
}

export type MergedResumeInflight = {
  messages: ChatMessage[]
  /** When set, later `message.delta` events append to this bubble. */
  streamId: string | null
  sawAssistantPayload: boolean
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function latestUserIndex(messages: readonly ChatMessage[], text = ''): number {
  const expected = normalizeText(text)

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]

    if (message?.role === 'user' && (!expected || normalizeText(chatMessageText(message)) === expected)) {
      return index
    }
  }

  return -1
}

function latestAssistantIndexAfter(messages: readonly ChatMessage[], index: number): number {
  for (let probe = messages.length - 1; probe > index; probe -= 1) {
    if (messages[probe]?.role === 'assistant') {
      return probe
    }
  }

  return -1
}

function appendMissingText(parts: ChatMessagePart[], type: 'reasoning' | 'text', incoming: string): ChatMessagePart[] {
  if (!incoming) {
    return parts
  }

  const append = type === 'reasoning' ? appendReasoningPart : appendAssistantTextPart

  const existing = parts
    .filter(part => part.type === type)
    .map(part => (part as { text: string }).text)
    .join('')

  if (!existing) {
    return append(parts, incoming)
  }

  if (existing === incoming || existing.endsWith(incoming)) {
    return parts
  }

  if (incoming.startsWith(existing)) {
    return append(parts, incoming.slice(existing.length))
  }

  const maxOverlap = Math.min(existing.length, incoming.length)
  let overlap = 0

  for (let size = maxOverlap; size > 0; size -= 1) {
    if (existing.endsWith(incoming.slice(0, size))) {
      overlap = size

      break
    }
  }

  return append(parts, incoming.slice(overlap))
}

function mergeAssistantParts(base: ChatMessagePart[], incoming: readonly ChatMessagePart[]): ChatMessagePart[] {
  let parts = [...base]

  for (const part of incoming) {
    if (part.type === 'text' || part.type === 'reasoning') {
      parts = appendMissingText(parts, part.type, part.text)

      continue
    }

    if (part.type === 'tool-call') {
      const toolIndex = part.toolCallId
        ? parts.findIndex(candidate => candidate.type === 'tool-call' && candidate.toolCallId === part.toolCallId)
        : -1

      if (toolIndex >= 0) {
        parts[toolIndex] = { ...parts[toolIndex], ...part } as ChatMessagePart
      } else {
        parts.push(part)
      }

      continue
    }

    parts.push(part)
  }

  return parts
}

/** Restore a checkpointed active-turn tail after the stored transcript.
 * Matching active user rows are reused; the checkpoint's richer assistant
 * structure replaces any poorer uncommitted tail returned by storage. */
export function mergeRecoveredTurnMessages(
  messages: readonly ChatMessage[],
  recovered: readonly ChatMessage[]
): ChatMessage[] {
  if (!recovered.length) {
    return [...messages]
  }

  const recoveredUserIndex = latestUserIndex(recovered)

  if (recoveredUserIndex < 0) {
    return mergeReconnectRaceMessages(messages, recovered)
  }

  const recoveredUser = recovered[recoveredUserIndex]
  const matchingUserIndex = latestUserIndex(messages, chatMessageText(recoveredUser))

  if (matchingUserIndex < 0) {
    return [...messages, ...recovered]
  }

  return [...messages.slice(0, matchingUserIndex + 1), ...recovered.slice(recoveredUserIndex + 1)]
}

/** Merge events that arrived after transport rebind but before resume finished.
 * These are chronologically newer than the recovered checkpoint and must never
 * be overwritten by the resume snapshot. */
export function mergeReconnectRaceMessages(
  messages: readonly ChatMessage[],
  raceMessages: readonly ChatMessage[]
): ChatMessage[] {
  if (!raceMessages.length) {
    return [...messages]
  }

  const raceUserIndex = latestUserIndex(raceMessages)
  const raceTail = raceUserIndex >= 0 ? raceMessages.slice(raceUserIndex + 1) : raceMessages
  const incomingAssistant = raceTail.findLast(message => message.role === 'assistant')

  if (!incomingAssistant) {
    return [...messages]
  }

  const userIndex = latestUserIndex(messages)
  const assistantIndex = latestAssistantIndexAfter(messages, userIndex)

  if (assistantIndex < 0) {
    return [...messages, incomingAssistant]
  }

  return messages.map((message, index) =>
    index === assistantIndex
      ? {
          ...message,
          parts: mergeAssistantParts(message.parts, incomingAssistant.parts),
          pending: message.pending || incomingAssistant.pending
        }
      : message
  )
}

/**
 * Re-attach a live mid-turn stream after desktop reconnect/reopen.
 *
 * The gateway keeps `inflight_turn` while the agent runs; Ink TUI already
 * hydrates it on resume. Desktop previously only flipped `busy` from
 * `running` and painted the frozen transcript — so reopen mid-run looked idle
 * and never showed the partial assistant / live deltas against a stream id.
 */
export function mergeResumeInflightMessages(
  messages: readonly ChatMessage[],
  inflight?: null | SessionInflightTurn
): MergedResumeInflight {
  if (!inflight) {
    return { messages: [...messages], sawAssistantPayload: false, streamId: null }
  }

  const assistant = String(inflight.assistant ?? '')
  const streaming = Boolean(inflight.streaming)
  const user = String(inflight.user ?? '').trim()

  if (!assistant && !streaming && !user) {
    return { messages: [...messages], sawAssistantPayload: false, streamId: null }
  }

  const next = [...messages]
  let userIndex = latestUserIndex(next, user)

  if (user && userIndex < 0) {
    // History usually already has this user turn; only seed when it's missing
    // (e.g. resume raced ahead of the DB flush).
    next.push({
      id: `resume-inflight-user-${Date.now()}`,
      parts: [textPart(user)],
      role: 'user',
      timestamp: Math.floor(Date.now() / 1000)
    })
    userIndex = next.length - 1
  }

  if (!assistant && !streaming) {
    return { messages: next, sawAssistantPayload: false, streamId: null }
  }

  const existingAssistantIndex = latestAssistantIndexAfter(next, userIndex)

  const streamId =
    existingAssistantIndex >= 0 ? next[existingAssistantIndex].id : `assistant-stream-resume-${Date.now()}`

  if (existingAssistantIndex >= 0) {
    next[existingAssistantIndex] = {
      ...next[existingAssistantIndex],
      parts: assistant
        ? appendMissingText(next[existingAssistantIndex].parts, 'text', assistant)
        : next[existingAssistantIndex].parts,
      pending: true
    }
  } else {
    next.push({
      id: streamId,
      parts: assistant ? [assistantTextPart(assistant)] : [],
      pending: true,
      role: 'assistant',
      timestamp: Math.floor(Date.now() / 1000)
    })
  }

  return {
    messages: next,
    sawAssistantPayload:
      Boolean(assistant) ||
      (existingAssistantIndex >= 0 && next[existingAssistantIndex].parts.some(part => part.type !== 'text' || part.text)),
    streamId
  }
}
