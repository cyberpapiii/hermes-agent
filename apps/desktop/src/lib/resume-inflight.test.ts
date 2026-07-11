import { describe, expect, it } from 'vitest'

import { type ChatMessage, reasoningPart, textPart } from '@/lib/chat-messages'
import {
  isResumeTurnActive,
  mergeReconnectRaceMessages,
  mergeRecoveredTurnMessages,
  mergeResumeInflightMessages
} from '@/lib/resume-inflight'

const user = (text: string, id = 'u1'): ChatMessage => ({
  id,
  parts: [textPart(text)],
  role: 'user',
  timestamp: 1
})

const assistant = (parts: ChatMessage['parts'], id = 'a1'): ChatMessage => ({
  id,
  parts,
  pending: true,
  role: 'assistant',
  timestamp: 2
})

describe('isResumeTurnActive', () => {
  it('treats running, streaming inflight, and live statuses as active', () => {
    expect(isResumeTurnActive({ running: true })).toBe(true)
    expect(isResumeTurnActive({ inflight: { streaming: true } })).toBe(true)
    expect(isResumeTurnActive({ status: 'streaming' })).toBe(true)
    expect(isResumeTurnActive({ status: 'working' })).toBe(true)
    expect(isResumeTurnActive({ status: 'waiting' })).toBe(true)
    expect(isResumeTurnActive({ running: false, status: 'idle' })).toBe(false)
    expect(isResumeTurnActive({})).toBe(false)
  })
})

describe('mergeResumeInflightMessages', () => {
  it('is a no-op without inflight', () => {
    const messages = [user('hi')]

    expect(mergeResumeInflightMessages(messages, null)).toEqual({
      messages,
      sawAssistantPayload: false,
      streamId: null
    })
  })

  it('seeds a pending assistant bubble and stream id from partial text', () => {
    const messages = [user('write a long answer')]

    const merged = mergeResumeInflightMessages(messages, {
      assistant: 'partial answer',
      streaming: true,
      user: 'write a long answer'
    })

    expect(merged.streamId).toMatch(/^assistant-stream-resume-/)
    expect(merged.sawAssistantPayload).toBe(true)
    expect(merged.messages).toHaveLength(2)
    expect(merged.messages[1]).toMatchObject({
      id: merged.streamId,
      pending: true,
      role: 'assistant'
    })
    expect(merged.messages[1]?.parts).toEqual([{ type: 'text', text: 'partial answer' }])
  })

  it('does not duplicate the user turn already present in history', () => {
    const messages = [user('write a long answer')]

    const merged = mergeResumeInflightMessages(messages, {
      assistant: 'hi',
      streaming: true,
      user: 'write a long answer'
    })

    expect(merged.messages.filter(m => m.role === 'user')).toHaveLength(1)
  })

  it('reuses a checkpointed assistant bubble and appends only missing official text', () => {
    const messages = [
      user('write a long answer'),
      assistant([reasoningPart('Inspect first.'), textPart('partial ')], 'checkpoint-stream')
    ]

    const merged = mergeResumeInflightMessages(messages, {
      assistant: 'partial answer',
      streaming: true,
      user: 'write a long answer'
    })

    expect(merged.streamId).toBe('checkpoint-stream')
    expect(merged.messages).toHaveLength(2)
    expect(merged.messages[1]?.parts).toEqual([
      { type: 'reasoning', text: 'Inspect first.' },
      { type: 'text', text: 'partial answer' }
    ])
  })

  it('adds a missing user turn when history has not flushed it yet', () => {
    const merged = mergeResumeInflightMessages([], {
      streaming: true,
      user: 'still typing context'
    })

    expect(merged.messages).toHaveLength(2)
    expect(merged.messages[0]).toMatchObject({ role: 'user' })
    expect(merged.messages[1]).toMatchObject({ pending: true, role: 'assistant' })
    expect(merged.sawAssistantPayload).toBe(false)
    expect(merged.streamId).toBeTruthy()
  })
})

describe('reconnect transcript recovery', () => {
  it('replaces a poorer stored active tail with the checkpointed structured turn', () => {
    const stored = [user('older request', 'u0'), assistant([textPart('older answer')], 'a0'), user('current request')]

    const checkpoint = [
      user('current request', 'checkpoint-user'),
      assistant(
        [
          reasoningPart('Plan the work.'),
          {
            type: 'tool-call',
            toolCallId: 'tool-1',
            toolName: 'read',
            args: { path: 'notes.md' },
            argsText: '{"path":"notes.md"}',
            result: { text: 'notes' }
          },
          textPart('Continuing.')
        ],
        'checkpoint-stream'
      )
    ]

    const merged = mergeRecoveredTurnMessages(stored, checkpoint)

    expect(merged.map(message => message.id)).toEqual(['u0', 'a0', 'u1', 'checkpoint-stream'])
    expect(merged.filter(message => message.role === 'user')).toHaveLength(2)
    expect(merged.at(-1)?.parts.map(part => part.type)).toEqual(['reasoning', 'tool-call', 'text'])
  })

  it('adds reconnect-race events to the checkpoint instead of replacing it', () => {
    const checkpoint = [
      user('current request'),
      assistant([reasoningPart('Plan the work.'), textPart('Before reconnect. ')], 'checkpoint-stream')
    ]

    const race = [
      assistant(
        [
          {
            type: 'tool-call',
            toolCallId: 'tool-2',
            toolName: 'search',
            args: { query: 'Hermes' },
            argsText: '{"query":"Hermes"}'
          },
          textPart('After reconnect.')
        ],
        'race-stream'
      )
    ]

    const merged = mergeReconnectRaceMessages(checkpoint, race)

    expect(merged).toHaveLength(2)
    expect(merged.at(-1)?.id).toBe('checkpoint-stream')
    expect(merged.at(-1)?.parts.map(part => part.type)).toEqual(['reasoning', 'text', 'tool-call', 'text'])
    expect(merged.at(-1)?.parts.at(-1)).toEqual({ type: 'text', text: 'After reconnect.' })
  })

  it('updates a race tool completion in place by tool call id', () => {
    const checkpoint = [
      user('current request'),
      assistant(
        [
          {
            type: 'tool-call',
            toolCallId: 'tool-2',
            toolName: 'search',
            args: { query: 'Hermes' },
            argsText: '{"query":"Hermes"}'
          }
        ],
        'checkpoint-stream'
      )
    ]

    const race = [
      assistant([
        {
          type: 'tool-call',
          toolCallId: 'tool-2',
          toolName: 'search',
          args: { query: 'Hermes' },
          argsText: '{"query":"Hermes"}',
          result: { count: 3 }
        }
      ])
    ]

    const merged = mergeReconnectRaceMessages(checkpoint, race)
    const tools = merged.at(-1)?.parts.filter(part => part.type === 'tool-call') ?? []

    expect(tools).toHaveLength(1)
    expect(tools[0]).toMatchObject({ result: { count: 3 }, toolCallId: 'tool-2' })
  })
})
