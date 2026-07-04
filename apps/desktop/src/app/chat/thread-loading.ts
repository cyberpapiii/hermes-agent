import type { ChatMessage } from '@/lib/chat-messages'

export type ThreadLoadingState = 'response' | 'session'

export function lastVisibleMessageIsUser(messages: ChatMessage[]): boolean {
  // Allocation-free reverse scan — runs in a hot $messages computed.
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (!messages[i].hidden) {
      return messages[i].role === 'user'
    }
  }

  return false
}

export function threadLoadingState(
  loadingSession: boolean,
  busy: boolean,
  awaitingResponse: boolean,
  lastVisibleIsUser: boolean
): ThreadLoadingState | undefined {
  if (loadingSession) {
    return 'session'
  }

  if (busy && awaitingResponse && lastVisibleIsUser) {
    return 'response'
  }

  return undefined
}

/** Composer stays mounted during session hydration; only hide for watch windows
 *  and the resume-exhausted error state (no live runtime to send to). */
export function shouldShowChatBar(resumeExhausted: boolean, isWatchWindow: boolean): boolean {
  return !resumeExhausted && !isWatchWindow
}

/** Lock composer input while the routed session is still hydrating or the
 *  gateway is down — avoids unmounting the editor (which caused switch flash). */
export function isChatBarDisabled(gatewayOpen: boolean, loadingSession: boolean): boolean {
  return !gatewayOpen || loadingSession
}

/** Draft/queue scope follows the URL target during route↔store mismatch. */
export function composerScopeKey(routedSessionId: string | null, selectedSessionId: string | null): string | null {
  return routedSessionId || selectedSessionId
}
