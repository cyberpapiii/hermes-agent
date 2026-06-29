import { describe, expect, it } from 'vitest'

import {
  MACOS_TRAFFIC_LIGHTS_COUNT,
  MACOS_TRAFFIC_LIGHTS_GAP,
  MACOS_TRAFFIC_LIGHTS_HEIGHT,
  TITLEBAR_CONTROL_GAP,
  TITLEBAR_CONTROL_OFFSET_X,
  TITLEBAR_CONTROLS_TOP,
  TITLEBAR_EDGE_INSET,
  TITLEBAR_FALLBACK_WINDOW_BUTTON_X,
  TITLEBAR_TRAFFIC_LIGHTS_TOOLS_GAP,
  titlebarControlsPosition
} from './titlebar'

describe('titlebarControlsPosition', () => {
  it('spaces left titlebar tools one group gap after the traffic lights', () => {
    expect(TITLEBAR_CONTROL_OFFSET_X).toBe(
      MACOS_TRAFFIC_LIGHTS_COUNT * MACOS_TRAFFIC_LIGHTS_HEIGHT +
        (MACOS_TRAFFIC_LIGHTS_COUNT - 1) * MACOS_TRAFFIC_LIGHTS_GAP +
        TITLEBAR_TRAFFIC_LIGHTS_TOOLS_GAP
    )
  })

  it('keeps the traffic-lights-to-tools gap larger than the within-tools gap', () => {
    expect(TITLEBAR_TRAFFIC_LIGHTS_TOOLS_GAP).toBeGreaterThan(TITLEBAR_CONTROL_GAP)
  })

  it('offsets controls from visible traffic lights', () => {
    expect(titlebarControlsPosition({ x: 24, y: 10 }).left).toBe(24 + TITLEBAR_CONTROL_OFFSET_X)
    expect(titlebarControlsPosition({ x: 24, y: 10 }).top).toBe(TITLEBAR_CONTROLS_TOP)
  })

  it('pins to the edge when macOS fullscreen hides traffic lights', () => {
    expect(titlebarControlsPosition({ x: 24, y: 10 }, true).left).toBe(TITLEBAR_EDGE_INSET)
  })

  it('pins to the edge on Windows/Linux where native controls render on the right', () => {
    expect(titlebarControlsPosition(null).left).toBe(TITLEBAR_EDGE_INSET)
  })

  it('uses the macOS fallback while the initial window state is unknown', () => {
    expect(titlebarControlsPosition(undefined).left).toBe(TITLEBAR_FALLBACK_WINDOW_BUTTON_X + TITLEBAR_CONTROL_OFFSET_X)
  })
})
