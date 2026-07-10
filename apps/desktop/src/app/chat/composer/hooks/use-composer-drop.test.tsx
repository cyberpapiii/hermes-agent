import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { HERMES_PATHS_MIME } from '../../hooks/use-composer-actions'

import { useComposerDrop } from './use-composer-drop'

function dragEvent() {
  return {
    dataTransfer: {
      getData: vi.fn(() => JSON.stringify([{ path: '/workspace/example.ts' }])),
      types: [HERMES_PATHS_MIME]
    },
    preventDefault: vi.fn(),
    stopPropagation: vi.fn()
  }
}

describe('useComposerDrop', () => {
  it('ignores form and editor drops while the composer is disabled', () => {
    const insertInlineRefs = vi.fn(() => true)
    const onAttachDroppedItems = vi.fn()

    const { result } = renderHook(() =>
      useComposerDrop({
        cwd: '/workspace',
        enabled: false,
        insertInlineRefs,
        onAttachDroppedItems,
        requestMainFocus: vi.fn()
      })
    )

    const formEvent = dragEvent()
    const inputEvent = dragEvent()

    act(() => {
      result.current.handleDrop(formEvent as never)
      result.current.handleInputDrop(inputEvent as never)
    })

    expect(insertInlineRefs).not.toHaveBeenCalled()
    expect(onAttachDroppedItems).not.toHaveBeenCalled()
    expect(formEvent.preventDefault).not.toHaveBeenCalled()
    expect(inputEvent.preventDefault).not.toHaveBeenCalled()
  })

  it('clears an active drag when the composer becomes disabled', async () => {
    const props = {
      cwd: '/workspace',
      enabled: true,
      insertInlineRefs: vi.fn(() => true),
      onAttachDroppedItems: vi.fn(),
      requestMainFocus: vi.fn()
    }

    const { rerender, result } = renderHook(({ enabled }) => useComposerDrop({ ...props, enabled }), {
      initialProps: { enabled: true }
    })

    act(() => result.current.handleDragEnter(dragEvent() as never))
    expect(result.current.dragActive).toBe(true)

    rerender({ enabled: false })

    await waitFor(() => expect(result.current.dragActive).toBe(false))
  })
})
