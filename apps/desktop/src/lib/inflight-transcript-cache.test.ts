import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { type ChatMessage, reasoningPart, textPart } from '@/lib/chat-messages'
import {
  __resetInflightTranscriptCacheForTests,
  checkpointInflightTranscript,
  clearInflightTranscriptCheckpoint,
  flushInflightTranscriptCheckpoints,
  readInflightTranscriptCheckpoint
} from '@/lib/inflight-transcript-cache'
import { onPersistenceEvent } from '@/lib/storage'

const messages = (): ChatMessage[] => [
  { id: 'old-user', parts: [textPart('old')], role: 'user' },
  { id: 'old-assistant', parts: [textPart('done')], role: 'assistant' },
  { id: 'live-user', parts: [textPart('current request')], role: 'user' },
  {
    id: 'live-assistant',
    parts: [reasoningPart('Plan.'), textPart('Working.')],
    pending: true,
    role: 'assistant'
  }
]

describe('inflight transcript checkpoint', () => {
  beforeEach(() => {
    window.localStorage.clear()
    __resetInflightTranscriptCacheForTests()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-11T12:00:00Z'))
  })

  afterEach(() => {
    __resetInflightTranscriptCacheForTests()
    vi.useRealTimers()
    window.localStorage.clear()
  })

  it('persists only the active turn tail and restores its structured parts', () => {
    checkpointInflightTranscript('stored-1', messages())
    flushInflightTranscriptCheckpoints()

    const restored = readInflightTranscriptCheckpoint('stored-1', 'current request')

    expect(restored?.messages.map(message => message.id)).toEqual(['live-user', 'live-assistant'])
    expect(restored?.messages[1]?.parts.map(part => part.type)).toEqual(['reasoning', 'text'])
  })

  it('coalesces background checkpoint writes while preserving an explicit synchronous flush', () => {
    checkpointInflightTranscript('stored-1', messages())

    vi.advanceTimersByTime(499)
    expect(window.localStorage.getItem('hermes.desktop.inflight-transcript.v1.stored-1')).toBeNull()

    vi.advanceTimersByTime(1)
    expect(window.localStorage.getItem('hermes.desktop.inflight-transcript.v1.stored-1')).not.toBeNull()

    clearInflightTranscriptCheckpoint('stored-1')
    checkpointInflightTranscript('stored-1', messages())
    flushInflightTranscriptCheckpoints()

    expect(window.localStorage.getItem('hermes.desktop.inflight-transcript.v1.stored-1')).not.toBeNull()
  })

  it('rejects a checkpoint for a different active user turn', () => {
    checkpointInflightTranscript('stored-1', messages())
    flushInflightTranscriptCheckpoints()

    expect(readInflightTranscriptCheckpoint('stored-1', 'different request')).toBeNull()
  })

  it('rejects and clears stale checkpoints', () => {
    checkpointInflightTranscript('stored-1', messages())
    flushInflightTranscriptCheckpoints()

    vi.advanceTimersByTime(13 * 60 * 60 * 1000)

    expect(readInflightTranscriptCheckpoint('stored-1')).toBeNull()
  })

  it('clears recovery state when a turn settles', () => {
    checkpointInflightTranscript('stored-1', messages())
    flushInflightTranscriptCheckpoints()
    clearInflightTranscriptCheckpoint('stored-1')

    expect(readInflightTranscriptCheckpoint('stored-1')).toBeNull()
  })

  it('deduplicates repeated idle clears until the session becomes busy again', () => {
    const operations: string[] = []

    const unsubscribe = onPersistenceEvent(event => {
      if (event.key.includes('inflight-transcript')) {
        operations.push(event.op)
      }
    })

    try {
      clearInflightTranscriptCheckpoint('stored-1')
      clearInflightTranscriptCheckpoint('stored-1')

      expect(operations).toEqual(['remove'])

      checkpointInflightTranscript('stored-1', messages())
      clearInflightTranscriptCheckpoint('stored-1')

      expect(operations).toEqual(['remove', 'remove'])
    } finally {
      unsubscribe()
    }
  })

  it('compacts oversized tool payloads without losing turn chronology', () => {
    const huge = 'x'.repeat(1_600_000)
    const active = messages()

    active[3] = {
      ...active[3],
      parts: [
        reasoningPart('Plan.'),
        {
          type: 'tool-call',
          toolCallId: 'huge-tool',
          toolName: 'read',
          args: { path: 'large.log' },
          argsText: '{"path":"large.log"}',
          result: { text: huge }
        },
        textPart('Still working.')
      ]
    }

    checkpointInflightTranscript('stored-1', active)
    flushInflightTranscriptCheckpoints()

    const restored = readInflightTranscriptCheckpoint('stored-1', 'current request')

    expect(restored?.messages[1]?.parts.map(part => part.type)).toEqual(['reasoning', 'tool-call', 'text'])
    expect(window.localStorage.getItem('hermes.desktop.inflight-transcript.v1.stored-1')?.length).toBeLessThan(
      750_000
    )
  })

  it('clears an older checkpoint when the current active turn cannot be represented safely', () => {
    checkpointInflightTranscript('stored-1', messages())
    flushInflightTranscriptCheckpoints()

    const tooLarge = messages()
    tooLarge[3] = {
      ...tooLarge[3],
      parts: Array.from({ length: 60 }, (_, index) => textPart(`${index}:${'x'.repeat(100_000)}`))
    }

    checkpointInflightTranscript('stored-1', tooLarge)
    flushInflightTranscriptCheckpoints()

    expect(window.localStorage.getItem('hermes.desktop.inflight-transcript.v1.stored-1')).toBeNull()
  })
})
