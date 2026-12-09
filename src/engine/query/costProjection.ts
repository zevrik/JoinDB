import type { Cost } from './types'

/**
 * The counters the comparison charts can show. `work` is rows examined plus comparisons: the total
 * the engine caps a run at.
 */
export type CostMetric = 'work' | 'steps' | 'rowsExamined' | 'comparisons'

export type CostSample = Record<CostMetric, number>

/** One real run at one data size: `rows` is the biggest table's row count. */
export type ScalePoint = { rows: number; cost: CostSample }

export type Projection = {
  value: number
  /** False when `rows` lies inside the measured range: the value comes from real runs. */
  projected: boolean
}

/** Points used to fit how fast cost grows past the last real run. */
const FIT_POINTS = 3
/** Growth steeper than this would be a measuring fluke; no plan here grows faster than n⁴. */
const MAX_EXPONENT = 4

export function toSample(cost: Cost, steps: number): CostSample {
  return {
    work: cost.rowsExamined + cost.comparisons,
    steps,
    rowsExamined: cost.rowsExamined,
    comparisons: cost.comparisons,
  }
}

/**
 * How cost grows with size, as an exponent k in cost ≈ c · rows^k, fitted by least squares on
 * log-log axes over the largest measured points. A nested loop over two tables gives k ≈ 2,
 * three tables k ≈ 3, an index lookup per row k ≈ 1.
 */
export function growthExponent(points: readonly ScalePoint[], metric: CostMetric): number {
  const usable = points
    .filter((point) => point.rows > 0 && point.cost[metric] > 0)
    .slice(-FIT_POINTS)
    .map((point) => ({ x: Math.log(point.rows), y: Math.log(point.cost[metric]) }))
  if (usable.length < 2) return 1
  const meanX = usable.reduce((sum, p) => sum + p.x, 0) / usable.length
  const meanY = usable.reduce((sum, p) => sum + p.y, 0) / usable.length
  const spread = usable.reduce((sum, p) => sum + (p.x - meanX) ** 2, 0)
  if (spread === 0) return 1
  const slope = usable.reduce((sum, p) => sum + (p.x - meanX) * (p.y - meanY), 0) / spread
  return Math.min(MAX_EXPONENT, Math.max(0, slope))
}

/**
 * The cost at `rows`. Between real runs it follows them (straight on log-log axes); past the
 * last one it extends the fitted growth, and says so.
 */
export function projectCost(
  points: readonly ScalePoint[],
  metric: CostMetric,
  rows: number,
): Projection | null {
  const sorted = [...points].sort((a, b) => a.rows - b.rows)
  const first = sorted[0]
  const last = sorted.at(-1)
  if (!first || !last) return null
  const exact = sorted.find((point) => point.rows === rows)
  if (exact) return { value: exact.cost[metric], projected: false }

  if (rows > last.rows) {
    const exponent = growthExponent(sorted, metric)
    return { value: last.cost[metric] * (rows / last.rows) ** exponent, projected: true }
  }
  if (rows <= first.rows) {
    const exponent = growthExponent(sorted.slice(0, 2), metric)
    return {
      value: first.cost[metric] * (rows / first.rows) ** exponent,
      projected: rows < first.rows,
    }
  }

  const upper = sorted.findIndex((point) => point.rows >= rows)
  const high = sorted[upper]
  const low = sorted[upper - 1]
  if (!high || !low) return { value: last.cost[metric], projected: false }
  const a = Math.max(low.cost[metric], 1)
  const b = Math.max(high.cost[metric], 1)
  const t = Math.log(rows / low.rows) / Math.log(high.rows / low.rows)
  return { value: Math.exp(Math.log(a) + t * (Math.log(b) - Math.log(a))), projected: false }
}
