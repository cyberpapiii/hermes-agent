import { describe, expect, it } from 'vitest'

import { COMPLETION_DRAWER_CLASS } from '@/app/chat/composer/completion-drawer'
import { cn } from '@/lib/utils'

import { composerDockCard, composerPanelCard, liquidGlassSurface } from './composer-dock'

describe('liquidGlassSurface', () => {
  it('hooks the shared CSS rim class, specular shadow, and composer blur/saturate', () => {
    expect(liquidGlassSurface).toContain('liquid-glass-surface')
    expect(liquidGlassSurface).toContain('shadow-[var(--shadow-composer-surface)]')
    expect(liquidGlassSurface).toContain('backdrop-blur-[0.875rem]')
    expect(liquidGlassSurface).toContain('backdrop-saturate-[1.16]')
  })

  it('does not force relative (would twMerge away consumer absolute)', () => {
    expect(liquidGlassSurface.split(/\s+/)).not.toContain('relative')
    expect(composerPanelCard.split(/\s+/)).not.toContain('relative')
  })
})

describe('composerPanelCard', () => {
  it('uses liquid-glass family instead of soft-surface drop shadow', () => {
    expect(composerPanelCard).toContain('liquid-glass-surface')
    expect(composerPanelCard).toContain('bg-(--overlay-surface-soft)')
    expect(composerPanelCard).toContain('shadow-[var(--shadow-composer-surface)]')
    expect(composerPanelCard).not.toContain('shadow-[var(--shadow-surface-soft)]')
    expect(composerPanelCard).not.toContain('shadow-nous')
  })

  it('wins soft-surface shadow when merged with DropdownMenuContent base classes', () => {
    const merged = cn('shadow-[var(--shadow-surface-soft)] backdrop-blur-md', composerPanelCard)
    expect(merged).toContain('shadow-[var(--shadow-composer-surface)]')
    expect(merged).not.toContain('shadow-[var(--shadow-surface-soft)]')
  })
})

describe('composerDockCard', () => {
  it('paints shared composer fill with liquid-glass material and relative for rim', () => {
    const card = composerDockCard('top')
    expect(card).toContain('bg-(--composer-fill)')
    expect(card).toContain('liquid-glass-surface')
    expect(card).toContain('relative')
    expect(card).toContain('rounded-t-[1.375rem]')
  })
})

describe('completion drawer shell', () => {
  it('keeps absolute positioning after composerPanelCard merge', () => {
    expect(COMPLETION_DRAWER_CLASS).toContain('absolute')
    expect(COMPLETION_DRAWER_CLASS).toContain('liquid-glass-surface')
  })
})
