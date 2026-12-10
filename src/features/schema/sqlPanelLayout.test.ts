import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PANEL_LAYOUT,
  MIN_CANVAS_WIDTH,
  MIN_PANEL_WIDTH,
  maxPanelWidth,
  parsePanelLayout,
  resolvePanelWidth,
} from './sqlPanelLayout'

describe('resolvePanelWidth', () => {
  it('uses 38% of the studio by default, but never less than the minimum', () => {
    expect(resolvePanelWidth(null, 1600)).toBe(608)
    expect(resolvePanelWidth(null, 800)).toBe(MIN_PANEL_WIDTH)
  })

  it('keeps a saved width inside the panel and canvas limits', () => {
    expect(resolvePanelWidth(500, 1400)).toBe(500)
    expect(resolvePanelWidth(100, 1400)).toBe(MIN_PANEL_WIDTH)
    expect(resolvePanelWidth(5000, 1400)).toBe(1400 - MIN_CANVAS_WIDTH)
  })

  it('never goes below the panel minimum, even in a tiny studio', () => {
    expect(maxPanelWidth(400)).toBe(MIN_PANEL_WIDTH)
    expect(resolvePanelWidth(900, 400)).toBe(MIN_PANEL_WIDTH)
  })
})

describe('parsePanelLayout', () => {
  it('reads a saved layout', () => {
    expect(parsePanelLayout('{"open":false,"width":420}')).toEqual({ open: false, width: 420 })
  })

  it('falls back to the default for missing or malformed input', () => {
    expect(parsePanelLayout(null)).toEqual(DEFAULT_PANEL_LAYOUT)
    expect(parsePanelLayout('not json')).toEqual(DEFAULT_PANEL_LAYOUT)
    expect(parsePanelLayout('42')).toEqual(DEFAULT_PANEL_LAYOUT)
    expect(parsePanelLayout('null')).toEqual(DEFAULT_PANEL_LAYOUT)
  })

  it('drops fields with the wrong type', () => {
    expect(parsePanelLayout('{"open":"yes","width":-3}')).toEqual({ open: true, width: null })
    expect(parsePanelLayout('{"open":false,"width":"wide"}')).toEqual({ open: false, width: null })
  })
})
