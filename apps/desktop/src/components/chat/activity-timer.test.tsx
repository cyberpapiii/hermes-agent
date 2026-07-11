import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  __elapsedTimerRegistrySizeForTests,
  __resetElapsedTimerRegistryForTests,
  useElapsedSeconds
} from './activity-timer'

function Probe({ active, startedAtMs, timerKey }: { active: boolean; startedAtMs?: number; timerKey?: string }) {
  const elapsed = useElapsedSeconds(active, timerKey, startedAtMs)

  return <span data-testid="elapsed">{elapsed}</span>
}

describe('useElapsedSeconds', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    __resetElapsedTimerRegistryForTests()
  })

  afterEach(() => {
    vi.useRealTimers()
    __resetElapsedTimerRegistryForTests()
  })

  it('keeps elapsed time stable across remounts for the same key', () => {
    const first = render(<Probe active timerKey="tool:abc" />)

    act(() => {
      vi.advanceTimersByTime(5_000)
    })

    expect(screen.getByTestId('elapsed').textContent).toBe('5')

    first.unmount()

    act(() => {
      vi.advanceTimersByTime(3_000)
    })

    render(<Probe active timerKey="tool:abc" />)

    expect(screen.getByTestId('elapsed').textContent).toBe('8')
  })

  it('uses a preserved start time and freezes the exact completed duration', () => {
    const startedAtMs = Date.now() - 4_000
    const view = render(<Probe active startedAtMs={startedAtMs} timerKey="reasoning:turn:0" />)

    expect(view.container.querySelector('[data-testid="elapsed"]')?.textContent).toBe('4')

    act(() => {
      vi.advanceTimersByTime(1_500)
    })

    view.rerender(<Probe active={false} startedAtMs={startedAtMs} timerKey="reasoning:turn:0" />)

    expect(view.container.querySelector('[data-testid="elapsed"]')?.textContent).toBe('5')

    act(() => {
      vi.advanceTimersByTime(10_000)
    })

    expect(view.container.querySelector('[data-testid="elapsed"]')?.textContent).toBe('5')
  })

  it('bounds completed timer history without evicting live timer records', () => {
    const live = render(<Probe active timerKey="live:preserve" />)

    act(() => {
      vi.advanceTimersByTime(2_000)
    })

    live.unmount()

    for (let index = 0; index < 520; index += 1) {
      const view = render(<Probe active={false} timerKey={`completed:${index}`} />)
      view.unmount()
    }

    expect(__elapsedTimerRegistrySizeForTests()).toBeLessThanOrEqual(512)

    act(() => {
      vi.advanceTimersByTime(3_000)
    })

    const restored = render(<Probe active timerKey="live:preserve" />)
    expect(restored.container.querySelector('[data-testid="elapsed"]')?.textContent).toBe('5')
  })
})
