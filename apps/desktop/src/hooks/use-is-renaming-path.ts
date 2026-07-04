import { useSyncExternalStore } from 'react'

import { $renamingPath } from '@/store/file-actions'

/**
 * Whether inline rename is active for a specific file path. A plain
 * `useStore($renamingPath)` in every tree row re-renders the whole tree when
 * rename starts or ends; the boolean snapshot only updates rows whose edit
 * state actually changed.
 */
export function useIsRenamingPath(path: string | null): boolean {
  return useSyncExternalStore(
    onChange => $renamingPath.listen(onChange),
    () => (path ? $renamingPath.get() === path : false),
    () => false
  )
}
