import { QueryClient } from '@tanstack/react-query'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { useEffect, useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ClientSessionState } from '@/app/types'
import { createClientSessionState } from '@/lib/chat-runtime'
import { replaceUsageForSession } from '@/lib/session-usage'
import type { TodoItem } from '@/lib/todos'
import { $currentUsage, $usageSessionId, setActiveSessionId } from '@/store/session'
import { $todosBySession, clearSessionTodos, setSessionTodos } from '@/store/todos'
import type { RpcEvent } from '@/types/hermes'

import { useMessageStream } from './index'

const SID = 'session-1'
const todo = (id: string, status: TodoItem['status']): TodoItem => ({ content: `task ${id}`, id, status })

let handleEvent: ((event: RpcEvent) => void) | null = null
let sessionStates = new Map<string, ClientSessionState>()

function Harness() {
  const activeSessionIdRef = useRef<string | null>(SID)
  const sessionStateByRuntimeIdRef = useRef(sessionStates)
  const queryClientRef = useRef(new QueryClient())

  const stream = useMessageStream({
    activeSessionIdRef,
    hydrateFromStoredSession: vi.fn(async () => undefined),
    queryClient: queryClientRef.current,
    refreshHermesConfig: vi.fn(async () => undefined),
    refreshSessions: vi.fn(async () => undefined),
    sessionStateByRuntimeIdRef,
    updateSessionState: (sessionId, updater) => {
      const current = sessionStateByRuntimeIdRef.current.get(sessionId) ?? createClientSessionState()
      const next = updater(current)
      sessionStateByRuntimeIdRef.current.set(sessionId, next)

      return next
    }
  })

  useEffect(() => {
    handleEvent = stream.handleGatewayEvent
  }, [stream.handleGatewayEvent])

  return null
}

async function mountStream() {
  render(<Harness />)
  await waitFor(() => expect(handleEvent).not.toBeNull())
}

const complete = () => act(() => handleEvent!({ payload: { text: 'done' }, session_id: SID, type: 'message.complete' }))

describe('useMessageStream turn-end todo cleanup', () => {
  beforeEach(() => {
    handleEvent = null
    sessionStates = new Map()
    setActiveSessionId(SID)
    replaceUsageForSession(SID, {})
    clearSessionTodos(SID)
  })

  afterEach(() => {
    cleanup()
    setActiveSessionId(null)
    replaceUsageForSession(null, {})
    clearSessionTodos(SID)
    vi.restoreAllMocks()
  })

  it('drops a still-active task list when the turn completes', async () => {
    await mountStream()
    setSessionTodos(SID, [todo('a', 'completed'), todo('b', 'in_progress')])

    complete()

    expect($todosBySession.get()[SID]).toBeUndefined()
  })

  it('keeps a finished list on completion so its linger shows the final checkmarks', async () => {
    await mountStream()
    setSessionTodos(SID, [todo('a', 'completed')])

    complete()

    // Not cleared immediately — the finished-list linger still owns it.
    expect($todosBySession.get()[SID]).toHaveLength(1)
  })

  it('drops a still-active task list when the turn errors out', async () => {
    await mountStream()
    setSessionTodos(SID, [todo('a', 'in_progress')])

    act(() => handleEvent!({ payload: { message: 'boom' }, session_id: SID, type: 'error' }))

    expect($todosBySession.get()[SID]).toBeUndefined()
  })

  it('keeps tool-bounded progress text when message.complete canonicalizes the final answer', async () => {
    await mountStream()

    act(() => {
      handleEvent!({ session_id: SID, type: 'message.start' })
      handleEvent!({ payload: { text: 'Checking the files.' }, session_id: SID, type: 'message.delta' })
      handleEvent!({
        payload: { args: { path: 'example.ts' }, id: 'read-1', name: 'read_file' },
        session_id: SID,
        type: 'tool.start'
      })
      handleEvent!({
        payload: { id: 'read-1', name: 'read_file', result: 'contents' },
        session_id: SID,
        type: 'tool.complete'
      })
      handleEvent!({ payload: { text: 'Streamed draft.' }, session_id: SID, type: 'message.delta' })
      handleEvent!({ payload: { text: 'Canonical final answer.' }, session_id: SID, type: 'message.complete' })
    })

    const parts = sessionStates.get(SID)?.messages[0]?.parts

    expect(parts).toMatchObject([
      { text: 'Checking the files.', type: 'text' },
      { toolCallId: 'read-1', toolName: 'read_file', type: 'tool-call' },
      { text: 'Canonical final answer.', type: 'text' }
    ])
  })

  it('applies a late reasoning preview without dropping already-visible text', async () => {
    await mountStream()

    act(() => {
      handleEvent!({ session_id: SID, type: 'message.start' })
      handleEvent!({ payload: { text: 'Visible answer.' }, session_id: SID, type: 'message.delta' })
      handleEvent!({ payload: { text: 'Recovered reasoning.' }, session_id: SID, type: 'reasoning.available' })
    })

    expect(sessionStates.get(SID)?.messages[0]?.parts).toMatchObject([
      { text: 'Recovered reasoning.', type: 'reasoning' },
      { text: 'Visible answer.', type: 'text' }
    ])
  })

  it('flushes queued stream deltas before the page unloads', async () => {
    await mountStream()

    act(() => {
      handleEvent!({ session_id: SID, type: 'message.start' })
      handleEvent!({ payload: { text: 'Last text before reload.' }, session_id: SID, type: 'message.delta' })
      window.dispatchEvent(new Event('pagehide'))
    })

    expect(sessionStates.get(SID)?.messages[0]?.parts).toEqual([
      { text: 'Last text before reload.', type: 'text' }
    ])
  })

  it('applies usage only for the active session', async () => {
    await mountStream()

    act(() => {
      handleEvent!({
        payload: { usage: { context_percent: 99, total: 999 } },
        session_id: 'background-session',
        type: 'session.info'
      })
      handleEvent!({
        payload: { usage: { context_percent: 24, total: 120 } },
        session_id: SID,
        type: 'session.info'
      })
    })

    expect($usageSessionId.get()).toBe(SID)
    expect($currentUsage.get()).toMatchObject({ context_percent: 24, total: 120 })
  })
})
