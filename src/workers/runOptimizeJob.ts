import { generateDataset } from '../engine/data/generateDataset'
import { largestTableRows, scaleRowCounts } from '../engine/data/scaleRowCounts'
import type { DataConfig, Dataset, Value } from '../engine/data/types'
import { formatQuery } from '../engine/optimizer/formatQuery'
import { suggestRewrites } from '../engine/optimizer/suggestRewrites'
import type { Suggestion } from '../engine/optimizer/types'
import type { QueryRun } from '../engine/query/executeQuery'
import { parseQuery } from '../engine/query/parseQuery'
import { resultFingerprint } from '../engine/query/resultFingerprint'
import { runQuery } from '../engine/query/runQuery'
import { QueryError, WorkLimitError, type JoinAlgorithm } from '../engine/query/types'
import type { Schema } from '../engine/schema/types'
import type {
  CheckedSuggestion,
  Measured,
  OptimizeRequest,
  OptimizeResponse,
} from './optimizeProtocol'

/** A run past this much work is too big for the data here: a few seconds in the engine. */
export const OPTIMIZE_MAX_WORK = 5_000_000
/** Smaller copies of the data, by rows in the biggest table, to compare rows on and to measure growth. */
const CHECK_SIZES = [25, 50, 100, 200, 400]
/** Copies always measured before the full data, so the growth predicts what the full data costs. */
const PROBE_SIZES = 3
/** A prediction this far past the limit skips the run; nearer ones are run to find out. */
const SKIP_MARGIN = 4

let cache: { key: string; dataset: Dataset } | null = null

function datasetFor(schema: Schema, config: DataConfig): Dataset {
  const key = JSON.stringify([schema, config])
  if (cache?.key !== key) cache = { key, dataset: generateDataset(schema, config).dataset }
  return cache.dataset
}

type Attempt = { run: QueryRun } | { tooBig: true }

/** Runs one version of the query on the full data (`size` null) or on a smaller copy. */
type Attempter = (query: string, size: number | null, algorithm: JoinAlgorithm) => Attempt

type Check = Pick<CheckedSuggestion, 'verdict' | 'checkedOn'>

/**
 * Finds rewrites of the query, then runs each next to the original on the user's data: same
 * rows means verified, and the counters show the step difference. When the original is too big
 * to finish, the rows are compared on the biggest smaller copy of the data that fits.
 */
export function runOptimizeJob(request: OptimizeRequest): OptimizeResponse {
  const { id, schema, config, indexes, sql, maxWork = OPTIMIZE_MAX_WORK } = request
  const started = performance.now()
  try {
    const suggestions = suggestRewrites(sql, schema, indexes)
    const largest = largestTableRows(schema, config.rowCounts)
    const datasets = new Map<number | null, { dataset: Dataset; largest: number }>()
    const dataFor = (size: number | null) => {
      const found = datasets.get(size)
      if (found) return found
      const rowCounts =
        size === null ? config.rowCounts : scaleRowCounts(schema, config.rowCounts, size)
      const made = {
        dataset:
          size === null
            ? datasetFor(schema, config)
            : generateDataset(schema, { ...config, rowCounts }).dataset,
        largest: largestTableRows(schema, rowCounts),
      }
      datasets.set(size, made)
      return made
    }
    // The original is run once per algorithm and size, however many rewrites it is checked against.
    const attempts = new Map<string, Attempt>()
    const attempt: Attempter = (query, size, joinAlgorithm) => {
      const key = `${joinAlgorithm}\u0000${size ?? 'full'}\u0000${query}`
      const found = attempts.get(key)
      if (found) return found
      let made: Attempt
      try {
        const options = { indexes, joinAlgorithm, maxWork, maxRecordedSteps: 0 }
        made = { run: runQuery(query, schema, dataFor(size).dataset, options) }
      } catch (error) {
        if (!(error instanceof WorkLimitError)) throw error
        made = { tooBig: true }
      }
      attempts.set(key, made)
      return made
    }

    const sizes = CHECK_SIZES.filter((size) => size < largest)
    const checked = suggestions.map((suggestion) =>
      checkSuggestion(
        suggestion,
        sql,
        sizes,
        largest,
        maxWork,
        attempt,
        (size) => dataFor(size).largest,
      ),
    )

    return {
      id,
      ok: true,
      result: {
        formatted: formatQuery(parseQuery(sql)),
        suggestions: checked,
        maxWork,
        largestTable: largest,
        durationMs: performance.now() - started,
      },
    }
  } catch (error) {
    if (error instanceof QueryError)
      return { id, ok: false, message: error.message, line: error.line }
    return { id, ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * Climbs the smaller copies, then the full data. Each step's cost is predicted from how the work
 * grew on the copies before it, and a run sure to pass the limit is skipped instead of waited for.
 */
function checkSuggestion(
  suggestion: Suggestion,
  sql: string,
  sizes: readonly number[],
  largest: number,
  maxWork: number,
  attempt: Attempter,
  rowsAt: (size: number) => number,
): CheckedSuggestion {
  const { algorithm } = suggestion
  const growth: { original: Point[]; rewrite: Point[] } = { original: [], rewrite: [] }
  let check: Check = { verdict: 'unverified', checkedOn: null }

  /** Runs both versions on one copy; false when the climb should stop. */
  const climb = (size: number): boolean => {
    const rows = rowsAt(size)
    const predicted = Math.max(predict(growth.original, rows), predict(growth.rewrite, rows))
    if (predicted > maxWork) return false
    const original = attempt(sql, size, algorithm)
    const rewrite = attempt(suggestion.sql, size, algorithm)
    if (!('run' in original) || !('run' in rewrite)) return false
    growth.original.push({ rows, work: workOf(original.run) })
    growth.rewrite.push({ rows, work: workOf(rewrite.run) })
    if (check.verdict !== 'different') {
      check = { verdict: compare(original.run, rewrite.run, suggestion), checkedOn: rows }
    }
    return true
  }

  let climbing = true
  for (const size of sizes.slice(0, PROBE_SIZES)) {
    climbing = climbing && climb(size)
  }

  const full = (query: string, points: readonly Point[]): Attempt =>
    predict(points, largest) > maxWork * SKIP_MARGIN
      ? { tooBig: true }
      : attempt(query, null, algorithm)
  const original = full(sql, growth.original)
  const rewrite = full(suggestion.sql, growth.rewrite)
  const measured = { original: measure(original), rewrite: measure(rewrite) }
  if ('run' in original && 'run' in rewrite) {
    return {
      ...suggestion,
      ...measured,
      verdict: compare(original.run, rewrite.run, suggestion),
      checkedOn: null,
    }
  }

  for (const size of sizes.slice(PROBE_SIZES)) {
    climbing = climbing && climb(size)
  }
  return { ...suggestion, ...measured, ...check }
}

type Point = { rows: number; work: number }

/**
 * The work at `rows`, extrapolated from the last two measurements as a power law (a cross join
 * of three tables grows as rows³). Zero, so the run goes ahead, when there is nothing to go on.
 */
function predict(points: readonly Point[], rows: number): number {
  const last = points.at(-1)
  const before = points.at(-2)
  if (!last || !before || before.work <= 0 || last.rows <= before.rows) return 0
  const exponent = Math.log(last.work / before.work) / Math.log(last.rows / before.rows)
  return last.work * (rows / last.rows) ** Math.max(0, exponent)
}

function workOf(run: QueryRun): number {
  return run.cost.rowsExamined + run.cost.comparisons
}

function measure(attempt: Attempt): Measured | null {
  if (!('run' in attempt)) return null
  const { run } = attempt
  return {
    cost: run.cost,
    steps: run.totalSteps,
    rowCount: run.rows.length,
    values: run.rows.length * run.columns.length,
  }
}

/** Same rows, in any order, on the columns the rewrite keeps. */
function compare(
  original: QueryRun,
  rewrite: QueryRun,
  suggestion: Suggestion,
): 'same' | 'different' {
  const keep = suggestion.keep
  const rows: Value[][] = keep
    ? original.rows.map((row) => keep.map((index) => row[index] ?? null))
    : original.rows
  const columns = keep ? keep.map((index) => original.columns[index] ?? '') : original.columns
  return resultFingerprint(columns, rows) === resultFingerprint(rewrite.columns, rewrite.rows)
    ? 'same'
    : 'different'
}
