import type { Dataset } from '../data/types'
import { buildIndex, type SortedIndex } from '../index/sortedIndex'
import { indexName, type IndexDef } from '../index/types'
import type { Schema } from '../schema/types'
import { chooseAccessPaths } from './accessPaths'
import { bindQuery } from './bindQuery'
import type { SourceData } from './evaluate'
import { executeQuery, type ExecuteOptions, type QueryRun } from './executeQuery'
import { parseQuery } from './parseQuery'

export type RunOptions = Omit<ExecuteOptions, 'access'> & {
  /** Indexes that exist; the planner decides which ones help. */
  indexes?: readonly IndexDef[]
  /** Builds an index or hands back a cached one. Building is setup, not part of the query's cost. */
  getIndex?: (def: IndexDef, build: () => SortedIndex) => SortedIndex
}

/** Parses, binds and runs one SELECT over a generated dataset. Throws `QueryError` on bad SQL. */
export function runQuery(
  sql: string,
  schema: Schema,
  dataset: Dataset,
  options: RunOptions = {},
): QueryRun {
  const { indexes = [], getIndex = (_def, build) => build(), ...execute } = options
  const query = bindQuery(parseQuery(sql), schema)
  const data: SourceData[] = query.sources.map((source) => {
    const table = dataset.tables.find((candidate) => candidate.tableId === source.tableId)
    return { rowCount: table?.rowCount ?? 0, columns: table?.columns ?? {} }
  })
  if (indexes.length === 0) return executeQuery(query, data, execute)

  const access = chooseAccessPaths(query, data, (source, columnId) => {
    const tableId = query.sources[source]?.tableId
    const def = indexes.find((index) => index.tableId === tableId && index.columnId === columnId)
    const table = schema.tables.find((candidate) => candidate.id === tableId)
    const column = table?.columns.find((candidate) => candidate.id === columnId)
    if (!def || !table || !column) return null
    return getIndex(def, () =>
      buildIndex(
        indexName(table.name, column.name),
        columnId,
        data[source]?.columns[columnId] ?? [],
      ),
    )
  })
  return executeQuery(query, data, { ...execute, access })
}
