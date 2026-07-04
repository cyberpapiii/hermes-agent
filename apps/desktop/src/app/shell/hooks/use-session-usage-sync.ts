import { useStore } from '@nanostores/react'
import { useEffect } from 'react'

import { fetchSessionContextUsage, invalidateUsageSession } from '@/lib/session-usage'
import { $activeSessionId } from '@/store/session'

export function useSessionUsageSync(
  requestGateway: <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>
) {
  const activeSessionId = useStore($activeSessionId)

  useEffect(() => {
    if (!activeSessionId) {
      invalidateUsageSession()

      return
    }

    let cancelled = false

    void fetchSessionContextUsage(activeSessionId, requestGateway).finally(() => {
      if (cancelled) {
        return
      }
    })

    return () => {
      cancelled = true
    }
  }, [activeSessionId, requestGateway])
}
