export interface HermesStartupMetrics {
  startedAt: number
  marks: Record<string, number>
}

declare global {
  interface Window {
    __HERMES_STARTUP__?: HermesStartupMetrics
  }
}

export function ensureStartupMetrics(): HermesStartupMetrics {
  if (typeof window === 'undefined') {
    return { startedAt: 0, marks: {} }
  }

  if (!window.__HERMES_STARTUP__) {
    window.__HERMES_STARTUP__ = {
      startedAt: performance.timeOrigin,
      marks: {}
    }
  }

  return window.__HERMES_STARTUP__
}

/** Record a boot/load milestone as ms since navigation start (performance.timeOrigin). */
export function markStartup(name: string) {
  const metrics = ensureStartupMetrics()

  if (metrics.marks[name] != null) {
    return
  }

  metrics.marks[name] = performance.now()
}

export function startupMarkMs(name: string): number | null {
  const metrics = typeof window !== 'undefined' ? window.__HERMES_STARTUP__ : undefined
  const mark = metrics?.marks[name]

  if (mark == null || metrics == null) {
    return null
  }

  return Math.round(mark)
}
