import { generateDataset } from '../engine/data/generateDataset'
import type { DataConfig, Dataset, TableData } from '../engine/data/types'
import type { QueryRun } from '../engine/query/executeQuery'
import { runQuery } from '../engine/query/runQuery'
import { QueryError } from '../engine/query/types'
import type { Schema } from '../engine/schema/types'
import type { QueryJobRequest, QueryJobResponse, SourceSnapshot } from './queryProtocol'

/** Result rows sent back for display. The full count travels separately. */
export const MAX_RESULT_ROWS = 200
/** Rows from the top of each table that are always sent, so the stage has something to show. */
const HEAD_ROWS = 30

/** The last generated dataset: running several queries on the same data skips regeneration. */
let cache: { key: string; dataset: Dataset } | null = null

function datasetFor(schema: Schema, config: DataConfig): Dataset {
  const key = JSON.stringify([schema, config])
  if (cache?.key !== key) cache = { key, dataset: generateDataset(schema, config).dataset }
  return cache.dataset
}

export function runQueryJob(request: QueryJobRequest): QueryJobResponse {
  const { id, schema, config, sql } = request
  try {
    const started = performance.now()
    const dataset = datasetFor(schema, config)
    const run = runQuery(sql, schema, dataset)
    return {
      id,
      ok: true,
      result: {
        columns: run.columns,
        rows: run.rows.slice(0, MAX_RESULT_ROWS),
        rowCount: run.rows.length,
        steps: run.steps,
        costs: run.costs,
        totalSteps: run.totalSteps,
        truncated: run.truncated,
        cost: run.cost,
        plan: run.plan,
        sources: snapshotSources(run, schema, dataset),
        durationMs: performance.now() - started,
      },
    }
  } catch (error) {
    if (error instanceof QueryError)
      return { id, ok: false, message: error.message, line: error.line }
    return { id, ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

/** Only the base rows the recorded steps touch, plus each table's first rows. */
function snapshotSources(run: QueryRun, schema: Schema, dataset: Dataset): SourceSnapshot[] {
  const wanted = run.sources.map(
    () => new Set<number>(Array.from({ length: HEAD_ROWS }, (_, i) => i)),
  )
  const aliasIndex = new Map(run.sources.map((source, index) => [source.alias, index]))
  for (const step of run.steps) {
    if (step.type === 'scan') wanted[aliasIndex.get(step.table) ?? -1]?.add(step.rowId)
    if ('rows' in step)
      step.rows.forEach((rowId, source) => rowId >= 0 && wanted[source]?.add(rowId))
  }

  return run.sources.map((source, index) => {
    const data: TableData | undefined = dataset.tables.find((t) => t.tableId === source.tableId)
    const table = schema.tables.find((t) => t.id === source.tableId)
    const rowCount = data?.rowCount ?? 0
    const ids = [...(wanted[index] ?? [])].filter((rowId) => rowId < rowCount).sort((a, b) => a - b)
    return {
      alias: source.alias,
      table: source.table,
      columns: source.columns,
      rowCount,
      rows: ids.map((rowId) => [
        rowId,
        (table?.columns ?? []).map((column) => data?.columns[column.id]?.[rowId] ?? null),
      ]),
    }
  })
}
