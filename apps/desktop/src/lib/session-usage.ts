import { computed } from 'nanostores'

import { $activeSessionId, $currentUsage, $usageSessionId, setCurrentUsage } from '@/store/session'
import type { ContextBreakdown, UsageStats } from '@/types/hermes'

import { contextUsagePercent } from '@/app/shell/context-usage-ring'
import { usageContextLabel } from '@/lib/statusbar'

export const EMPTY_USAGE_STATS: UsageStats = {
  calls: 0,
  input: 0,
  output: 0,
  total: 0
}

type GatewayRequest = <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>

let inflightContextUsage: { promise: Promise<ContextBreakdown | null>; sessionId: string } | null = null

export const $sessionContextBreakdown = {
  get(): { sessionId: string; data: ContextBreakdown } | null {
    return sessionContextBreakdownCache
  },
  set(entry: { sessionId: string; data: ContextBreakdown } | null) {
    sessionContextBreakdownCache = entry
    contextBreakdownListeners.forEach(listener => listener())
  },
  subscribe(listener: () => void) {
    contextBreakdownListeners.add(listener)

    return () => {
      contextBreakdownListeners.delete(listener)
    }
  }
}

let sessionContextBreakdownCache: { sessionId: string; data: ContextBreakdown } | null = null
const contextBreakdownListeners = new Set<() => void>()

export interface StatusbarContextReadout {
  label: string
  percent: number
  synced: boolean
}

let cachedStatusbarContextReadout: StatusbarContextReadout = {
  label: '',
  percent: 0,
  synced: false
}

/** Narrow statusbar subscription — only notifies when context meter fields change,
 *  not when unrelated token/cost counters update on the same usage object. */
export const $statusbarContextReadout = computed(
  [$currentUsage, $usageSessionId, $activeSessionId],
  (usage, usageSessionId, activeSessionId) => {
    const synced = isUsageSynced(activeSessionId, usageSessionId)
    const percent = synced ? contextUsagePercent(usage.context_percent) : 0
    const label = synced ? usageContextLabel(usage) : ''

    if (
      cachedStatusbarContextReadout.synced === synced &&
      cachedStatusbarContextReadout.percent === percent &&
      cachedStatusbarContextReadout.label === label
    ) {
      return cachedStatusbarContextReadout
    }

    cachedStatusbarContextReadout = { label, percent, synced }

    return cachedStatusbarContextReadout
  }
)

function buildUsageStats(patch: Partial<UsageStats>): UsageStats {
  return {
    calls: patch.calls ?? 0,
    input: patch.input ?? 0,
    output: patch.output ?? 0,
    total: patch.total ?? 0,
    context_max: patch.context_max,
    context_percent: patch.context_percent,
    context_used: patch.context_used,
    estimated_total: patch.estimated_total,
    cost_usd: patch.cost_usd
  }
}

export function getCachedContextBreakdown(sessionId: string | null): ContextBreakdown | null {
  if (!sessionId) {
    return null
  }

  const cached = $sessionContextBreakdown.get()

  return cached?.sessionId === sessionId ? cached.data : null
}

function applyContextBreakdown(sessionId: string, breakdown: ContextBreakdown) {
  $sessionContextBreakdown.set({ sessionId, data: breakdown })
  mergeUsageForActiveSession(sessionId, {
    context_max: breakdown.context_max,
    context_percent: breakdown.context_percent,
    context_used: breakdown.context_used,
    estimated_total: breakdown.estimated_total
  })
}

/** Drop stale context/token stats at session-switch boundary. */
export function replaceUsageForSession(sessionId: string | null, patch: Partial<UsageStats> = {}) {
  $usageSessionId.set(sessionId)
  setCurrentUsage(buildUsageStats(patch))

  if (!sessionId) {
    $sessionContextBreakdown.set(null)
  }
}

export function invalidateUsageSession() {
  $usageSessionId.set(null)
}

/** Merge gateway usage into the active session readout. */
export function mergeUsageForActiveSession(sessionId: string, patch: Partial<UsageStats>) {
  if ($activeSessionId.get() !== sessionId) {
    return
  }

  $usageSessionId.set(sessionId)
  setCurrentUsage(current => ({ ...current, ...patch }))
}

export function isUsageSynced(sessionId: string | null, usageSessionId: string | null): boolean {
  return Boolean(sessionId) && usageSessionId === sessionId
}

/**
 * Statusbar context meter — uses session.context_breakdown (same source as the
 * popover). session.usage often omits context_percent on resumed sessions.
 */
export async function fetchSessionContextUsage(
  sessionId: string,
  requestGateway: GatewayRequest,
  options?: { force?: boolean }
): Promise<ContextBreakdown | null> {
  if (!options?.force) {
    const cached = getCachedContextBreakdown(sessionId)

    if (cached) {
      if ($activeSessionId.get() === sessionId) {
        applyContextBreakdown(sessionId, cached)
      }

      return cached
    }
  }

  if (inflightContextUsage?.sessionId === sessionId) {
    return inflightContextUsage.promise
  }

  const promise = requestGateway<ContextBreakdown>('session.context_breakdown', { session_id: sessionId })
    .then(breakdown => {
      if ($activeSessionId.get() !== sessionId || !breakdown) {
        return breakdown ?? null
      }

      applyContextBreakdown(sessionId, breakdown)

      return breakdown
    })
    .catch(() => null)
    .finally(() => {
      if (inflightContextUsage?.sessionId === sessionId) {
        inflightContextUsage = null
      }
    })

  inflightContextUsage = { promise, sessionId }

  return promise
}

/** @deprecated alias — prefer fetchSessionContextUsage */
export const fetchSessionUsage = fetchSessionContextUsage

export function seedUsageFromStoredTokens(input = 0, output = 0) {
  setCurrentUsage(current => ({
    ...current,
    calls: 0,
    input,
    output,
    total: input + output,
    context_max: undefined,
    context_percent: undefined,
    context_used: undefined
  }))
}
