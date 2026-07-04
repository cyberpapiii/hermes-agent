import { useSyncExternalStore } from 'react'

import { $attentionSessionIds } from '@/store/session'

/**
 * Whether a session is waiting on user input (clarify / needs-input), as a
 * coarse edge per row. Subscribing to the full `$attentionSessionIds` array via
 * `useStore` re-renders every sidebar row on any membership change; the boolean
 * snapshot bails out unless *this* session's attention state flips.
 */
export function useSessionNeedsAttention(sessionId: string): boolean {
  return useSyncExternalStore(
    onChange => $attentionSessionIds.listen(onChange),
    () => $attentionSessionIds.get().includes(sessionId),
    () => false
  )
}
