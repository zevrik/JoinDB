import {
  projectCost,
  toSample,
  type CostMetric,
  type CostSample,
  type Projection,
} from '../../engine/query/costProjection'
import type { QueryOutcome, ScaleSeries } from '../../workers/compareProtocol'
import type { CompareQuery } from './compareStore'

/** Positions of the smallest values, ignoring missing ones. Several means a tie. */
export function cheapest(values: readonly (number | null)[]): number[] {
  const present = values.filter((value): value is number => value !== null)
  if (present.length === 0) return []
  const best = Math.min(...present)
  return values.flatMap((value, index) => (value === best ? [index] : []))
}

/** True when every query that ran returned the same rows, false when two differ. */
export function sameRows(outcomes: readonly QueryOutcome[]): boolean | null {
  const fingerprints = outcomes.flatMap((outcome) => (outcome.ok ? [outcome.fingerprint] : []))
  if (fingerprints.length < 2) return null
  return fingerprints.every((fingerprint) => fingerprint === fingerprints[0])
}

/** One query's cost at a size on the slider: measured when a real run covers it. */
export function costAt(
  series: ScaleSeries | undefined,
  metric: CostMetric,
  rows: number,
): Projection | null {
  return series ? projectCost(series.points, metric, rows) : null
}

/** "12× more" style comparison against the cheapest value. */
export function timesMore(value: number, best: number): string | null {
  if (best <= 0) return value > 0 ? 'more' : null
  const ratio = value / best
  if (ratio < 1.05) return null
  return ratio < 10 ? `${ratio.toFixed(1)}×` : `${Math.round(ratio).toLocaleString('en-US')}×`
}

const METRICS = ['work', 'steps', 'rowsExamined', 'comparisons'] as const

/**
 * What a query cost on the current data: its real counters, or, when it was too big to run here,
 * its cost projected from the smaller runs of the Break-it measurement.
 */
export function effectiveCost(
  outcome: QueryOutcome,
  series: ScaleSeries | undefined,
  rows: number,
): { sample: CostSample; projected: boolean } | null {
  if (outcome.ok) return { sample: toSample(outcome.cost, outcome.steps), projected: false }
  if (!outcome.tooBig || !series || series.points.length === 0) return null
  const sample = { work: 0, steps: 0, rowsExamined: 0, comparisons: 0 }
  for (const metric of METRICS)
    sample[metric] = Math.round(costAt(series, metric, rows)?.value ?? 0)
  return { sample, projected: true }
}

export type CompareRow = {
  query: CompareQuery
  outcome: QueryOutcome
  /** Null when the query failed and there is nothing to project from. */
  sample: CostSample | null
  projected: boolean
  /** Did the least work; several queries can tie. */
  winner: boolean
}

/** Each query of a run with its cost, and which did the least work. */
export function compareRows(
  ran: readonly CompareQuery[],
  outcomes: readonly QueryOutcome[],
  scale: readonly ScaleSeries[] | undefined,
  rows: number,
): CompareRow[] {
  const entries = ran.flatMap((query, index) => {
    const outcome = outcomes[index]
    if (!outcome) return []
    const cost = effectiveCost(outcome, scale?.[index], rows)
    return [{ query, outcome, sample: cost?.sample ?? null, projected: cost?.projected ?? false }]
  })
  const winners = new Set(cheapest(entries.map((entry) => entry.sample?.work ?? null)))
  return entries.map((entry, index) => ({ ...entry, winner: winners.has(index) }))
}
