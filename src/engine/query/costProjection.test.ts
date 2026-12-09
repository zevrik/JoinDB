import { describe, expect, it } from 'vitest'
import { growthExponent, projectCost, type ScalePoint } from './costProjection'
import { resultFingerprint } from './resultFingerprint'

/** Points that grow exactly as rows^k. */
const powerLaw = (k: number, sizes: number[]): ScalePoint[] =>
  sizes.map((rows) => ({
    rows,
    cost: {
      work: 3 * rows ** k,
      steps: rows ** k,
      rowsExamined: rows ** k,
      comparisons: 2 * rows ** k,
    },
  }))

describe('growthExponent', () => {
  it('recovers linear, quadratic and cubic growth', () => {
    const sizes = [100, 200, 400, 800]
    expect(growthExponent(powerLaw(1, sizes), 'rowsExamined')).toBeCloseTo(1, 6)
    expect(growthExponent(powerLaw(2, sizes), 'rowsExamined')).toBeCloseTo(2, 6)
    expect(growthExponent(powerLaw(3, sizes), 'comparisons')).toBeCloseTo(3, 6)
  })

  it('falls back to linear with too few points, and never fits shrinking cost', () => {
    expect(growthExponent(powerLaw(2, [100]), 'steps')).toBe(1)
    const shrinking: ScalePoint[] = [
      { rows: 100, cost: { work: 100, steps: 50, rowsExamined: 50, comparisons: 50 } },
      { rows: 200, cost: { work: 80, steps: 40, rowsExamined: 40, comparisons: 40 } },
    ]
    expect(growthExponent(shrinking, 'steps')).toBe(0)
  })
})

describe('projectCost', () => {
  const points = powerLaw(2, [100, 200, 400])

  it('uses the real runs inside the measured range', () => {
    expect(projectCost(points, 'rowsExamined', 200)).toEqual({ value: 40_000, projected: false })
    const between = projectCost(points, 'rowsExamined', 300)
    expect(between?.projected).toBe(false)
    expect(between?.value).toBeCloseTo(90_000, 0)
  })

  it('extends the fitted growth past the last run, and marks it projected', () => {
    const far = projectCost(points, 'rowsExamined', 10_000_000)
    expect(far?.projected).toBe(true)
    expect(far?.value).toBeCloseTo(1e14, -8)
  })

  it('has nothing to say without any run', () => {
    expect(projectCost([], 'steps', 1000)).toBeNull()
  })
})

describe('resultFingerprint', () => {
  it('ignores row order but not values, counts or types', () => {
    const a = resultFingerprint(['x'], [[1], [2], [2]])
    expect(resultFingerprint(['x'], [[2], [1], [2]])).toBe(a)
    expect(resultFingerprint(['x'], [[1], [2]])).not.toBe(a)
    expect(resultFingerprint(['x'], [['1'], [2], [2]])).not.toBe(a)
  })
})
