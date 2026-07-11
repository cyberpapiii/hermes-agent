import { atom } from 'nanostores'

import type { TodoItem } from '@/lib/todos'

/**
 * Live todo list per runtime session, rendered by the composer status stack
 * (the inline transcript panel is gone). Fed from:
 *
 * - live `todo` tool events (use-message-stream)
 * - session.resume when the turn is still running (refresh mid-turn)
 * - post-turn stored-session hydration — finished lists only (short linger)
 */
export const $todosBySession = atom<Record<string, TodoItem[]>>({})

export const todoListActive = (todos: readonly TodoItem[]) =>
  todos.some(t => t.status === 'pending' || t.status === 'in_progress')

export type TodosHydrationOptions = {
  /** True when the gateway reports the session turn is still in flight
   *  (e.g. desktop refresh mid-run). Active lists are restored only then. */
  turnActive?: boolean
}

// Decide which todo list to restore from stored history.
//
// - Finished list → always restore (short linger so the last checkmark shows).
// - Active list + turn still running → restore (refresh mid-turn must not wipe
//   the Tasks card; later `todo` tool events may not re-fire if the plan is
//   unchanged while the agent keeps working).
// - Active list + turn idle → drop. Post-turn rehydration would otherwise
//   re-pin a stale unfinished plan above the composer forever.
//
// Returns null when there's nothing to restore (caller should clear).
export function todosForHydration(
  todos: readonly TodoItem[] | null,
  options: TodosHydrationOptions = {}
): TodoItem[] | null {
  if (!todos) {
    return null
  }

  if (!todoListActive(todos)) {
    return [...todos]
  }

  return options.turnActive ? [...todos] : null
}

// Once a list finishes (every item completed/cancelled), the final state
// lingers just long enough to see the last checkmark land, then the group
// drops out of the stack on its own.
const FINISHED_LINGER_MS = 4_000
const clearTimers = new Map<string, ReturnType<typeof setTimeout>>()

function cancelScheduledClear(sid: string) {
  const timer = clearTimers.get(sid)

  if (timer !== undefined) {
    clearTimeout(timer)
    clearTimers.delete(sid)
  }
}

export function setSessionTodos(sid: string, todos: TodoItem[]) {
  if (!sid) {
    return
  }

  cancelScheduledClear(sid)
  $todosBySession.set({ ...$todosBySession.get(), [sid]: todos })

  if (!todoListActive(todos)) {
    clearTimers.set(
      sid,
      setTimeout(() => {
        clearTimers.delete(sid)
        clearSessionTodos(sid)
      }, FINISHED_LINGER_MS)
    )
  }
}

export function clearSessionTodos(sid: string) {
  cancelScheduledClear(sid)

  const map = $todosBySession.get()

  if (!(sid in map)) {
    return
  }

  const { [sid]: _drop, ...rest } = map
  $todosBySession.set(rest)
}

// Drop a still-active todo list (any pending/in_progress item) — used at turn
// end, when an unfinished list means the turn stopped without a final `todo`
// update, so the "Tasks N/M" panel would otherwise stay pinned above the
// composer forever. A finished list is left untouched so its short linger
// still shows the last checkmark landing.
export function clearActiveSessionTodos(sid: string) {
  const todos = $todosBySession.get()[sid]

  if (!todos || !todoListActive(todos)) {
    return
  }

  clearSessionTodos(sid)
}
