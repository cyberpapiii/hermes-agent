import { describe, expect, it } from 'vitest'

import type { ChatMessage } from '@/lib/chat-messages'

import { lastVisibleMessageIsUser, composerScopeKey, isChatBarDisabled, shouldShowChatBar, threadLoadingState } from './thread-loading'

function message(id: string, role: ChatMessage['role'], hidden = false): ChatMessage {
  return {
    id,
    role,
    parts: [{ type: 'text', text: `${role}:${id}` }],
    hidden
  }
}

describe('thread loading state', () => {
  it('returns session when routed session is still hydrating', () => {
    expect(threadLoadingState(true, true, true, false)).toBe('session')
  })

  it('returns response while awaiting an assistant reply to the last visible user message', () => {
    const messages = [message('u1', 'user'), message('a1', 'assistant', true)]

    expect(lastVisibleMessageIsUser(messages)).toBe(true)
    expect(threadLoadingState(false, true, true, lastVisibleMessageIsUser(messages))).toBe('response')
  })

  it('does not show response loading when the last visible message is not user-authored', () => {
    const messages = [message('u1', 'user'), message('a1', 'assistant')]

    expect(lastVisibleMessageIsUser(messages)).toBe(false)
    expect(threadLoadingState(false, true, true, lastVisibleMessageIsUser(messages))).toBeUndefined()
  })
})

describe('composer mount policy', () => {
  it('keeps the chat bar mounted while a routed session hydrates', () => {
    expect(shouldShowChatBar(false, false)).toBe(true)
    expect(isChatBarDisabled(true, true)).toBe(true)
    expect(isChatBarDisabled(true, false)).toBe(false)
  })

  it('still hides the chat bar for watch windows and resume exhaustion', () => {
    expect(shouldShowChatBar(false, true)).toBe(false)
    expect(shouldShowChatBar(true, false)).toBe(false)
  })

  it('scopes drafts to the routed session during route/store mismatch', () => {
    expect(composerScopeKey('route-b', 'store-a')).toBe('route-b')
    expect(composerScopeKey(null, 'store-a')).toBe('store-a')
  })
})
