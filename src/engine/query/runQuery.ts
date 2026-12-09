import type { Dataset } from '../data/types'
import type { Schema } from '../schema/types'
import { bindQuery } from './bindQuery'
import type { SourceData } from './evaluate'
import { executeQuery, type ExecuteOptions, type QueryRun } from './executeQuery'
import { parseQuery } from './parseQuery'

/** Parses, binds and runs one SELECT over a generated dataset. Throws `QueryError` on bad SQL. */
export function runQuery(
  sql: string,
  schema: Schema,
  dataset: Dataset,
  options?: ExecuteOptions,
): QueryRun {
  const query = bindQuery(parseQuery(sql), schema)
  const data: SourceData[] = query.sources.map((source) => {
    const table = dataset.tables.find((candidate) => candidate.tableId === source.tableId)
    return { rowCount: table?.rowCount ?? 0, columns: table?.columns ?? {} }
  })
  return executeQuery(query, data, options)
}
