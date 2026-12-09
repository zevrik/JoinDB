import { generateDataset } from '../engine/data/generateDataset'
import type { DataConfig, Dataset, TableData } from '../engine/data/types'
import { estimateIndexCost } from '../engine/index/indexCost'
import type { SortedIndex } from '../engine/index/sortedIndex'
import { indexName, type IndexDef } from '../engine/index/types'
import type { QueryRun } from '../engine/query/executeQuery'
import { runQuery } from '../engine/query/runQuery'
import { QueryError, type JoinAlgorithm } from '../engine/query/types'
import type { Schema } from '../engine/schema/types'
import type {
  BaselineRun,
  IndexReport,
  QueryJobRequest,
  QueryJobResponse,
  SourceSnapshot,
} from './queryProtocol'

/** Result rows sent back for display. The full count travels separately. */
export const MAX_RESULT_ROWS = 200
/** Rows from the top of each table that are always sent, so the stage has something to show. */
const HEAD_ROWS = 30

/**
 * The last generated dataset and the indexes built on it: running several queries on the same
 * data skips regeneration, and an index is built once, as it would exist in a real database.
 */
let cache: { key: string; dataset: Dataset; indexes: Map<string, SortedIndex> } | null = null

function cacheFor(schema: Schema, config: DataConfig) {
  const key = JSON.stringify([schema, config])
  if (cache?.key !== key) {
    cache = { key, dataset: generateDataset(schema, config).dataset, indexes: new Map() }
  }
  return cache
}

export function runQueryJob(request: QueryJobRequest): QueryJobResponse {
  const { id, schema, config, sql, indexes, joinAlgorithm = 'nested' } = request
  try {
    const started = performance.now()
    const { dataset, indexes: built } = cacheFor(schema, config)
    const run = runQuery(sql, schema, dataset, {
      indexes,
      joinAlgorithm,
      getIndex: (def, build) => {
        const key = `${def.tableId}:${def.columnId}`
        const index = built.get(key) ?? build()
        built.set(key, index)
        return index
      },
    })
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
        nodeStats: run.nodeStats,
        sources: snapshotSources(run, schema, dataset),
        baseline: indexes.length > 0 ? runBaseline(sql, schema, dataset, joinAlgorithm) : null,
        indexes: reportIndexes(indexes, run.usedIndexes, schema, dataset),
        joinAlgorithm,
        durationMs: performance.now() - started,
      },
    }
  } catch (error) {
    if (error instanceof QueryError)
      return { id, ok: false, message: error.message, line: error.line }
    return { id, ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

function runBaseline(
  sql: string,
  schema: Schema,
  dataset: Dataset,
  joinAlgorithm: JoinAlgorithm,
): BaselineRun {
  try {
    const run = runQuery(sql, schema, dataset, { maxRecordedSteps: 0, joinAlgorithm })
    return { ok: true, cost: run.cost, totalSteps: run.totalSteps, plan: run.plan }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

function reportIndexes(
  indexes: readonly IndexDef[],
  used: readonly string[],
  schema: Schema,
  dataset: Dataset,
): IndexReport[] {
  return indexes.flatMap((def) => {
    const table = schema.tables.find((candidate) => candidate.id === def.tableId)
    const column = table?.columns.find((candidate) => candidate.id === def.columnId)
    if (!table || !column) return []
    const name = indexName(table.name, column.name)
    const values = dataset.tables.find((t) => t.tableId === def.tableId)?.columns[def.columnId]
    return [
      {
        ...def,
        name,
        table: table.name,
        column: column.name,
        used: used.includes(name),
        cost: estimateIndexCost(column.dataType, values ?? []),
      },
    ]
  })
}

/** Only the base rows the recorded steps touch, plus each table's first rows. */
function snapshotSources(run: QueryRun, schema: Schema, dataset: Dataset): SourceSnapshot[] {
  const wanted = run.sources.map(
    () => new Set<number>(Array.from({ length: HEAD_ROWS }, (_, i) => i)),
  )
  const aliasIndex = new Map(run.sources.map((source, index) => [source.alias, index]))
  for (const step of run.steps) {
    if (step.type === 'scan' || step.type === 'build') {
      wanted[aliasIndex.get(step.table) ?? -1]?.add(step.rowId)
    }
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
      tableId: source.tableId,
      columns: source.columns,
      rowCount,
      rows: ids.map((rowId) => [
        rowId,
        (table?.columns ?? []).map((column) => data?.columns[column.id]?.[rowId] ?? null),
      ]),
    }
  })
}
