import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  EMPTY_USAGE_STATS,
  fetchSessionContextUsage,
  isUsageSynced,
  mergeUsageForActiveSession,
  replaceUsageForSession,
  seedUsageFromStoredTokens
} from '@/lib/session-usage'
import { $activeSessionId, $currentUsage, $usageSessionId } from '@/store/session'

describe('session-usage', () => {
  beforeEach(() => {
    $activeSessionId.set(null)
    $usageSessionId.set(null)
    $currentUsage.set(EMPTY_USAGE_STATS)
  })

  it('replaceUsageForSession clears stale context fields on switch', () => {
    $currentUsage.set({
      ...EMPTY_USAGE_STATS,
      context_max: 272_000,
      context_percent: 55,
      context_used: 148_800
    })

    replaceUsageForSession(null, { input: 100, output: 50, total: 150 })

    expect($currentUsage.get().context_max).toBeUndefined()
    expect($currentUsage.get().context_percent).toBeUndefined()
    expect($currentUsage.get().input).toBe(100)
    expect($usageSessionId.get()).toBeNull()
  })

  it('mergeUsageForActiveSession ignores background session updates', () => {
    $activeSessionId.set('runtime-a')
    mergeUsageForActiveSession('runtime-b', { context_percent: 99 })

    expect($currentUsage.get().context_percent).toBeUndefined()
  })

  it('mergeUsageForActiveSession applies usage for the focused session', () => {
    $activeSessionId.set('runtime-a')
    mergeUsageForActiveSession('runtime-a', {
      context_max: 200_000,
      context_percent: 40,
      context_used: 80_000
    })

    expect($usageSessionId.get()).toBe('runtime-a')
    expect($currentUsage.get().context_percent).toBe(40)
  })

  it('isUsageSynced requires matching session ids', () => {
    expect(isUsageSynced('runtime-a', 'runtime-a')).toBe(true)
    expect(isUsageSynced('runtime-a', 'runtime-b')).toBe(false)
    expect(isUsageSynced(null, null)).toBe(false)
  })

  it('fetchSessionContextUsage dedupes concurrent requests for the same session', async () => {
    $activeSessionId.set('runtime-a')
    const breakdown = {
      categories: [],
      context_max: 100,
      context_percent: 10,
      context_used: 10,
      estimated_total: 10,
      model: 'test'
    }
    const requestGateway = vi.fn(async (method: string) => {
      if (method === 'session.context_breakdown') {
        return breakdown
      }

      return null
    }) as <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>

    const [first, second] = await Promise.all([
      fetchSessionContextUsage('runtime-a', requestGateway),
      fetchSessionContextUsage('runtime-a', requestGateway)
    ])

    expect(requestGateway).toHaveBeenCalledTimes(1)
    expect(first?.context_percent).toBe(10)
    expect(second?.context_percent).toBe(10)
    expect($usageSessionId.get()).toBe('runtime-a')
  })

  it('seedUsageFromStoredTokens clears context while listing sidebar totals', () => {
    $currentUsage.set({
      ...EMPTY_USAGE_STATS,
      context_max: 1,
      context_percent: 100,
      context_used: 1
    })

    seedUsageFromStoredTokens(12, 34)

    expect($currentUsage.get()).toMatchObject({
      input: 12,
      output: 34,
      total: 46
    })
    expect($currentUsage.get().context_max).toBeUndefined()
  })
})
