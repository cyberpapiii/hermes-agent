import { useEffect, useRef, useState } from 'react'

// Module-level registry so timers survive component unmount/remount (e.g.
// when a tool row scrolls out and back). Keyed by caller-supplied timerKey;
// anonymous timers (no key) start fresh each mount.
type TimerRecord = {
  startedAt: number
  stoppedAt?: number
}

const timerByKey = new Map<string, TimerRecord>()
const MAX_RETAINED_TIMER_RECORDS = 512

function pruneCompletedTimers(): void {
  if (timerByKey.size <= MAX_RETAINED_TIMER_RECORDS) {
    return
  }

  for (const [key, record] of timerByKey) {
    if (record.stoppedAt === undefined) {
      continue
    }

    timerByKey.delete(key)

    if (timerByKey.size <= MAX_RETAINED_TIMER_RECORDS) {
      break
    }
  }
}

function timerRecord(key?: string, initialStartedAt?: number): TimerRecord {
  const proposedStart = initialStartedAt ?? Date.now()

  if (!key) {
    return { startedAt: proposedStart }
  }

  const existing = timerByKey.get(key)

  if (existing !== undefined) {
    if (initialStartedAt !== undefined && initialStartedAt < existing.startedAt) {
      existing.startedAt = initialStartedAt
    }

    return existing
  }

  const record = { startedAt: proposedStart }
  timerByKey.set(key, record)
  pruneCompletedTimers()

  return record
}

function elapsedSeconds(record: TimerRecord, now = Date.now()): number {
  return Math.max(0, Math.floor(((record.stoppedAt ?? now) - record.startedAt) / 1000))
}

export function formatElapsed(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`
  }

  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function useElapsedSeconds(active = true, timerKey?: string, initialStartedAt?: number): number {
  const timer = useRef(timerRecord(timerKey, initialStartedAt))
  const lastKey = useRef(timerKey)
  const [elapsed, setElapsed] = useState(() => elapsedSeconds(timer.current))

  if (lastKey.current !== timerKey) {
    timer.current = timerRecord(timerKey, initialStartedAt)
    lastKey.current = timerKey
  }

  useEffect(() => {
    if (!active) {
      timer.current.stoppedAt ??= Date.now()
      pruneCompletedTimers()
      setElapsed(elapsedSeconds(timer.current))

      return
    }

    if (timerKey) {
      timer.current = timerRecord(timerKey, initialStartedAt)
    }

    const tick = () => setElapsed(elapsedSeconds(timer.current))
    tick()
    const id = window.setInterval(tick, 1000)

    return () => window.clearInterval(id)
  }, [active, initialStartedAt, timerKey])

  return elapsed
}

export function __resetElapsedTimerRegistryForTests() {
  timerByKey.clear()
}

export function __elapsedTimerRegistrySizeForTests(): number {
  return timerByKey.size
}
