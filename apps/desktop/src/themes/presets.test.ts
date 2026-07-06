import { describe, expect, it } from 'vitest'

import { BUILTIN_THEME_LIST, BUILTIN_THEMES, DEFAULT_TYPOGRAPHY, EMOJI_FALLBACK } from './presets'

// #40364: none of the UI text/mono fonts carry emoji glyphs, so every font
// stack must end with a color-emoji fallback or emoji render as tofu on
// platforms whose default font lacks them (e.g. Linux).
describe('theme typography emoji fallback (#40364)', () => {
  const stacks: Array<[string, string]> = [
    ['DEFAULT_TYPOGRAPHY.fontSans', DEFAULT_TYPOGRAPHY.fontSans],
    ['DEFAULT_TYPOGRAPHY.fontMono', DEFAULT_TYPOGRAPHY.fontMono],
    // A theme may override only fontMono (fontSans then falls back to the
    // default, which already carries the emoji stack), so skip undefined.
    ...BUILTIN_THEME_LIST.flatMap(theme =>
      (
        [
          [`${theme.name}.fontSans`, theme.typography?.fontSans],
          [`${theme.name}.fontMono`, theme.typography?.fontMono]
        ] as Array<[string, string | undefined]>
      ).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    )
  ]

  it.each(stacks)('%s includes a color-emoji font', (_label, stack) => {
    expect(stack).toMatch(/Apple Color Emoji|Segoe UI Emoji|Noto Color Emoji|(^|,\s*)emoji\b/)
  })

  it('EMOJI_FALLBACK lists the major platform emoji fonts', () => {
    expect(EMOJI_FALLBACK).toContain('Apple Color Emoji')
    expect(EMOJI_FALLBACK).toContain('Segoe UI Emoji')
    expect(EMOJI_FALLBACK).toContain('Noto Color Emoji')
  })
})

describe('built-in Codex theme', () => {
  it('exposes the Codex theme v1 palette as a selectable built-in theme', () => {
    expect(BUILTIN_THEMES['codex-theme-v1']).toMatchObject({
      label: 'Codex Theme V1',
      colors: {
        background: '#1f1f1e',
        foreground: '#c2c1b8',
        popover: '#2b2b29',
        primary: '#cc7d5e',
        sidebarBackground: '#232322',
        userBubble: '#252524'
      },
      semanticColors: {
        diffAdded: '#00c853',
        diffRemoved: '#ff5f38',
        skill: '#cc7d5e'
      },
      surfaceColors: {
        chrome: '#1f1f1e',
        codeCard: '#2b2b2a',
        composer: '#2c2c2a',
        composerScrolled: '#2c2c2a',
        popover: '#2b2b29',
        popoverSoft: '#2b2b29',
        rowActive: '#2e2e2c',
        rowHover: '#282826',
        sidebar: '#232322',
        userBubble: '#252524'
      },
      typography: {
        fontSans: expect.stringMatching(/^-apple-system, BlinkMacSystemFont, "SF Pro Text"/),
        fontWeight: '445'
      }
    })
  })
})
