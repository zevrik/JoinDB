import { describe, expect, it } from 'vitest'
import {
  decadeDomain,
  decadeTicks,
  formatCompact,
  logScale,
  rowsToSlider,
  sliderToRows,
  SLIDER_MAX_ROWS,
  SLIDER_MIN_ROWS,
} from './chartScale'

describe('logScale', () => {
  it('gives each decade the same length, and inverts', () => {
    const scale = logScale([10, 10_000], [0, 300])
    expect(scale.map(10)).toBe(0)
    expect(scale.map(100)).toBeCloseTo(100)
    expect(scale.map(10_000)).toBeCloseTo(300)
    expect(scale.invert(200)).toBeCloseTo(1000)
  })

  it('maps a reversed range, as the y axis uses', () => {
    const scale = logScale([1, 100], [200, 0])
    expect(scale.map(10)).toBeCloseTo(100)
  })
})

describe('decade domain and ticks', () => {
  it('rounds out to whole powers of ten and ignores zero', () => {
    expect(decadeDomain([0, 250, 42_000])).toEqual([100, 100_000])
    expect(decadeDomain([1000])).toEqual([1000, 10_000])
    expect(decadeDomain([])).toEqual([1, 10])
  })

  it('thins the ticks on a tall axis', () => {
    expect(decadeTicks([10, 10_000])).toEqual([10, 100, 1000, 10_000])
    const ticks = decadeTicks([1, 1e22], 6)
    expect(ticks.length).toBeLessThanOrEqual(6)
    expect(ticks[0]).toBe(1)
  })
})

describe('the Break-it slider', () => {
  it('runs from 1K to 10M rows on a log scale', () => {
    expect(sliderToRows(0)).toBe(SLIDER_MIN_ROWS)
    expect(sliderToRows(1)).toBe(SLIDER_MAX_ROWS)
    expect(sliderToRows(0.5)).toBe(100_000)
    expect(rowsToSlider(100_000)).toBeCloseTo(0.5)
    expect(rowsToSlider(1)).toBe(0)
  })
})

describe('formatCompact', () => {
  it('shortens counts', () => {
    expect(formatCompact(950)).toBe('950')
    expect(formatCompact(12_345)).toBe('12.3K')
    expect(formatCompact(999_600)).toBe('1M')
    expect(formatCompact(3_400_000)).toBe('3.4M')
    expect(formatCompact(2e12)).toBe('2T')
  })

  it('switches to powers of ten past trillions', () => {
    expect(formatCompact(1.6e22)).toBe('1.6 × 10²²')
    expect(formatCompact(1e15)).toBe('10¹⁵')
  })
})
