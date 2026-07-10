import { describe, expect, it } from 'vitest'

import { classifyToolBucket, groupToolsForSummary, summarizeToolGroup } from './tool-aggregation'
import type { ToolPart } from './types'

function tool(name: string, index: number, extra: Partial<ToolPart> = {}): { index: number; part: ToolPart } {
  return {
    index,
    part: {
      toolCallId: `${name}:${index}`,
      toolName: name,
      type: 'tool-call',
      ...extra
    }
  }
}

describe('groupToolsForSummary', () => {
  it('merges consecutive same-bucket tools and splits on bucket change', () => {
    const groups = groupToolsForSummary([
      tool('terminal', 0),
      tool('terminal', 1),
      tool('read_file', 2),
      tool('tool_describe', 3),
      tool('tool_describe', 4)
    ])

    expect(groups).toEqual([
      { kind: 'group', bucket: 'shell', items: [tool('terminal', 0), tool('terminal', 1)] },
      { kind: 'single', item: tool('read_file', 2) },
      { kind: 'group', bucket: 'meta', items: [tool('tool_describe', 3), tool('tool_describe', 4)] }
    ])
  })

  it('keeps singleton tools as single groups', () => {
    expect(groupToolsForSummary([tool('read_file', 0)])).toEqual([{ kind: 'single', item: tool('read_file', 0) }])
  })

  it('keeps failed tools out of success aggregates', () => {
    expect(
      groupToolsForSummary([tool('terminal', 0), tool('terminal', 1, { isError: true }), tool('terminal', 2)])
    ).toEqual([
      { kind: 'single', item: tool('terminal', 0) },
      { kind: 'single', item: tool('terminal', 1, { isError: true }) },
      { kind: 'single', item: tool('terminal', 2) }
    ])
  })

  it('keeps structured result failures out of success aggregates', () => {
    expect(
      groupToolsForSummary([
        tool('web_search', 0),
        tool('web_search', 1, { result: { message: 'rate limited', success: false } }),
        tool('web_search', 2)
      ])
    ).toEqual([
      { kind: 'single', item: tool('web_search', 0) },
      {
        kind: 'single',
        item: tool('web_search', 1, { result: { message: 'rate limited', success: false } })
      },
      { kind: 'single', item: tool('web_search', 2) }
    ])
  })
})

describe('summarizeToolGroup', () => {
  it('prefers a shared backend summary when every tool carries the same one', () => {
    const summary = summarizeToolGroup({
      kind: 'group',
      bucket: 'search',
      items: [
        tool('web_search', 0, { result: { summary: 'Did 5 searches' } }),
        tool('web_search', 1, { result: { summary: 'Did 5 searches' } })
      ]
    })

    expect(summary).toBe('Did 5 searches')
  })

  it('summarizes shell bursts with a command preview and extra count', () => {
    const summary = summarizeToolGroup({
      kind: 'group',
      bucket: 'shell',
      items: [
        tool('terminal', 0, { args: { command: "printf 'status\\n'" } }),
        tool('terminal', 1, { args: { command: 'git status' } }),
        tool('terminal', 2, { args: { command: 'npm test' } })
      ]
    })

    expect(summary).toContain('printf')
    expect(summary).toMatch(/\+ 2 commands/)
  })

  it('classifies meta tools', () => {
    expect(classifyToolBucket('tool_describe')).toBe('meta')
    expect(classifyToolBucket('skill_view')).toBe('meta')
  })
})
