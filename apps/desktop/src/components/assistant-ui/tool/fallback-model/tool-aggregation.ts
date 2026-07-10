import { translateNow } from '@/i18n'
import { summarizeShellCommand } from '@/lib/summarize-command'
import { extractToolErrorMessage } from '@/lib/tool-result-summary'

import { contextValue, numberValue, parseMaybeObject } from './format'
import type { ToolPart } from './types'

export type ToolBucket = 'meta' | 'other' | 'read' | 'search' | 'shell' | 'write'

export interface IndexedToolPart {
  index: number
  part: ToolPart
}

export type ToolSummaryGroup =
  | { items: IndexedToolPart[]; kind: 'group'; bucket: ToolBucket }
  | { item: IndexedToolPart; kind: 'single' }

const META_TOOL_NAMES = new Set([
  'describe_tool',
  'get_tool_schema',
  'list_tools',
  'skill_view',
  'tool_call',
  'tool_describe',
  'view_skill'
])

const SHELL_TOOL_NAMES = new Set(['bash', 'execute_code', 'run_terminal_cmd', 'terminal'])

const READ_TOOL_NAMES = new Set([
  'glob',
  'grep',
  'list_dir',
  'list_files',
  'read_file',
  'ripgrep',
  'search_files',
  'view_file'
])

const SEARCH_TOOL_NAMES = new Set(['web_extract', 'web_search'])

const WRITE_TOOL_NAMES = new Set(['edit_file', 'patch', 'write_file'])

const NON_AGGREGATABLE = new Set(['clarify', 'image_generate', 'todo'])

function firstStringField(record: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const value = record[key]

    if (typeof value === 'string' && value.trim()) {
      return value.trim()
    }
  }

  return ''
}

function resultSummary(part: ToolPart): string {
  const result = parseMaybeObject(part.result)
  const summary = firstStringField(result, ['summary', 'message', 'detail'])

  return summary.replace(/\s*in\s+\d+(?:\.\d+)?s\s*$/i, '').trim()
}

function shellCommandPreview(part: ToolPart): string {
  const args = parseMaybeObject(part.args)
  const command = firstStringField(args, ['command', 'code', 'context', 'preview']) || contextValue(args)

  return command ? summarizeShellCommand(command) : ''
}

export function classifyToolBucket(toolName: string): ToolBucket {
  if (META_TOOL_NAMES.has(toolName) || toolName.startsWith('tool_') || toolName.endsWith('_tool')) {
    return 'meta'
  }

  if (SHELL_TOOL_NAMES.has(toolName)) {
    return 'shell'
  }

  if (READ_TOOL_NAMES.has(toolName)) {
    return 'read'
  }

  if (SEARCH_TOOL_NAMES.has(toolName)) {
    return 'search'
  }

  if (WRITE_TOOL_NAMES.has(toolName)) {
    return 'write'
  }

  return 'other'
}

export function isAggregatableTool(toolName: string): boolean {
  return !NON_AGGREGATABLE.has(toolName)
}

export function toolPartHasFailureSignal(part: ToolPart): boolean {
  if (part.isError || extractToolErrorMessage(part.result)) {
    return true
  }

  const result = parseMaybeObject(part.result)

  if (result.success === false || result.ok === false) {
    return true
  }

  if (typeof result.status === 'string' && /\b(error|failed|failure)\b/i.test(result.status)) {
    return true
  }

  const exit = numberValue(result.exit_code)
  const hasOutput = Boolean(firstStringField(result, ['output', 'stdout', 'stderr'])?.trim())

  return exit !== null && exit !== 0 && !hasOutput
}

export function groupToolsForSummary(items: readonly IndexedToolPart[]): ToolSummaryGroup[] {
  const groups: ToolSummaryGroup[] = []
  let pending: IndexedToolPart[] = []
  let pendingBucket: ToolBucket | null = null

  const flush = () => {
    if (!pending.length) {
      return
    }

    if (pending.length === 1) {
      groups.push({ kind: 'single', item: pending[0]! })
    } else {
      groups.push({ kind: 'group', bucket: pendingBucket ?? 'other', items: [...pending] })
    }

    pending = []
    pendingBucket = null
  }

  for (const item of items) {
    if (toolPartHasFailureSignal(item.part) || !isAggregatableTool(item.part.toolName)) {
      flush()
      groups.push({ kind: 'single', item })

      continue
    }

    const bucket = classifyToolBucket(item.part.toolName)

    if (pending.length && pendingBucket !== bucket) {
      flush()
    }

    pendingBucket = bucket
    pending.push(item)
  }

  flush()

  return groups
}

function sharedBackendSummary(items: readonly IndexedToolPart[]): string {
  const summaries = items.map(item => resultSummary(item.part)).filter(Boolean)

  if (!summaries.length || summaries.length !== items.length) {
    return ''
  }

  const [first] = summaries

  return summaries.every(summary => summary === first) ? first! : ''
}

export function summarizeToolGroup(group: Extract<ToolSummaryGroup, { kind: 'group' }>): string {
  const shared = sharedBackendSummary(group.items)

  if (shared) {
    return shared
  }

  const count = group.items.length

  switch (group.bucket) {
    case 'shell': {
      const preview = shellCommandPreview(group.items[0]!.part)

      if (preview && count > 1) {
        return translateNow('assistant.tool.aggregation.ranCommandsExtra', preview, count - 1)
      }

      if (preview) {
        return translateNow('assistant.tool.aggregation.ranCommand', preview)
      }

      return translateNow('assistant.tool.aggregation.ranCommandCount', count)
    }

    case 'read': {
      const reads = group.items.filter(item => item.part.toolName === 'read_file').length

      const lists = group.items.filter(item =>
        ['glob', 'list_dir', 'list_files', 'search_files'].includes(item.part.toolName)
      ).length

      if (reads > 0 && lists > 0) {
        return translateNow('assistant.tool.aggregation.readAndListed', count)
      }

      return translateNow('assistant.tool.aggregation.readFiles', count)
    }

    case 'search':
      return translateNow('assistant.tool.aggregation.ranSearches', count)

    case 'write':
      return translateNow('assistant.tool.aggregation.editedFiles', count)

    case 'meta':
      return translateNow('assistant.tool.aggregation.exploredTools', count)

    default:
      return translateNow('assistant.tool.aggregation.ranActions', count)
  }
}

export function toolGroupIcon(group: Extract<ToolSummaryGroup, { kind: 'group' }>): string | undefined {
  switch (group.bucket) {
    case 'shell':
      return 'terminal'

    case 'read':
      return 'file'

    case 'search':
      return 'search'

    case 'write':
      return 'edit'

    case 'meta':
      return 'tools'

    default:
      return 'tools'
  }
}
