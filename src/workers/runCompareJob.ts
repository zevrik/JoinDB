import { generateDataset } from '../engine/data/generateDataset'
import { largestTableRows, scaleRowCounts } from '../engine/data/scaleRowCounts'
import type { DataConfig, Dataset } from '../engine/data/types'
import { projectCost, toSample } from '../engine/query/costProjection'
import type { ScalePoint } from '../engine/query/costProjection'
import { resultFingerprint } from '../engine/query/resultFingerprint'
import { runQuery } from '../engine/query/runQuery'
import { QueryError, WorkLimitError } from '../engine/query/types'
import type { Schema } from '../engine/schema/types'
import type {
  CompareRequest,
  CompareResponse,
  QueryOutcome,
  ScaleRequest,
  ScaleResponse,
  ScaleSeries,
} from './compareProtocol'

/**
 * Biggest-table sizes measured for the Break-it chart, doubling each time. Generating the rows
 * costs more than running most queries, so measuring stops at a few thousand rows.
 */
export const SCALE_SIZES = [25, 50, 100, 200, 400, 800, 1600, 3200, 6400]
/**
 * No run here may need more work than this, about a second in the engine. The engine's own cap is
 * ten times higher, but past this the cost is projected from smaller runs instead of waited for.
 */
export const STOP_WORK = 2_000_000
/**
 * A compare run may do a little more, so a two-table nested loop over the default 1,000 rows still
 * runs for real. Past it the UI shows the query's projected cost.
 */
export const COMPARE_MAX_WORK = 5_000_000
/** The whole measurement stops here, whatever is left, so the chart never waits long. */
const TIME_BUDGET_MS = 8_000

/** The last generated dataset, reused while the settings stay the same. */
let cache: { key: string; dataset: Dataset } | null = null

function datasetFor(schema: Schema, config: DataConfig): Dataset {
  const key = JSON.stringify([schema, config])
  if (cache?.key !== key) cache = { key, dataset: generateDataset(schema, config).dataset }
  return cache.dataset
}

/** Runs every query on the same data and reports what each one cost. */
export function runCompareJob(request: CompareRequest): CompareResponse {
  const { id, schema, config, indexes, queries, maxWork = COMPARE_MAX_WORK } = request
  try {
    const dataset = datasetFor(schema, config)
    const outcomes = queries.map((sql): QueryOutcome => {
      const started = performance.now()
      try {
        const run = runQuery(sql, schema, dataset, {
          indexes,
          maxRecordedSteps: 0,
          maxWork,
        })
        return {
          ok: true,
          cost: run.cost,
          steps: run.totalSteps,
          rowCount: run.rows.length,
          fingerprint: resultFingerprint(run.columns, run.rows),
          usedIndexes: run.usedIndexes,
          durationMs: performance.now() - started,
        }
      } catch (error) {
        if (!(error instanceof QueryError)) throw error
        const tooBig = error instanceof WorkLimitError
        return { ok: false, message: error.message, line: error.line, tooBig }
      }
    })
    return {
      id,
      ok: true,
      result: { outcomes, largestTable: largestTableRows(schema, config.rowCounts) },
    }
  } catch (error) {
    return { id, ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * Runs every query at growing data sizes, with the biggest table doubling and the others scaled
 * along, until each query gets too expensive to run. Every point is a real run.
 */
export function runScaleJob(request: ScaleRequest): ScaleResponse {
  const { id, schema, config, indexes, queries } = request
  const sizes = request.sizes ?? SCALE_SIZES
  const stopWork = request.stopWork ?? STOP_WORK
  const started = performance.now()
  const series: ScaleSeries[] = queries.map(() => ({ points: [], stopped: null }))

  try {
    for (const size of sizes) {
      const measuring = series.filter((entry) => entry.stopped === null)
      if (measuring.length === 0) break
      if (performance.now() - started > TIME_BUDGET_MS) {
        for (const entry of measuring)
          entry.stopped = 'Out of measuring time; the rest is projected.'
        break
      }
      const rowCounts = scaleRowCounts(schema, config.rowCounts, size)
      const { dataset } = generateDataset(schema, { ...config, rowCounts })
      const rows = largestTableRows(schema, rowCounts)

      queries.forEach((sql, index) => {
        const entry = series[index]
        if (!entry || entry.stopped !== null) return
        const last = entry.points.at(-1)
        const stop = () => {
          entry.stopped = `Measured up to ${(last?.rows ?? 0).toLocaleString('en-US')} rows; past that, projected.`
        }
        // A cubic query does eight times the work at the next size, so look before running.
        if (last && predictedWork(entry.points, rows) > stopWork) return stop()
        try {
          const run = runQuery(sql, schema, dataset, {
            indexes,
            maxRecordedSteps: 0,
            maxWork: stopWork,
          })
          entry.points.push({ rows, cost: toSample(run.cost, run.totalSteps) })
        } catch (error) {
          if (!(error instanceof QueryError)) throw error
          if (last && error instanceof WorkLimitError) return stop()
          entry.stopped = error.message
        }
      })
    }
    return { id, ok: true, result: { series, durationMs: performance.now() - started } }
  } catch (error) {
    return { id, ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

function predictedWork(points: ScalePoint[], rows: number): number {
  return projectCost(points, 'work', rows)?.value ?? 0
}
