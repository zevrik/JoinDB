import { describe, expect, it } from 'vitest'
import { niceRowCount, rowsToSlider, SLIDER_STEPS, sliderToRows } from './rowScale'

describe('row scale', () => {
  it('spans 10 to 1,000,000 rows on a log scale', () => {
    expect(sliderToRows(0)).toBe(10)
    expect(sliderToRows(SLIDER_STEPS)).toBe(1_000_000)
    expect(sliderToRows(SLIDER_STEPS * 0.6)).toBe(10_000)
  })

  it('lands on round numbers', () => {
    expect(niceRowCount(10_023)).toBe(10_000)
    expect(niceRowCount(2_468)).toBe(2_500)
    expect(niceRowCount(3)).toBe(10)
  })

  it('maps a row count back to the same slider position', () => {
    for (const count of [10, 100, 1000, 10_000, 1_000_000]) {
      expect(sliderToRows(rowsToSlider(count))).toBe(count)
    }
  })
})
