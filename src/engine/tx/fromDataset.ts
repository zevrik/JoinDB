import type { Dataset } from '../data/types'
import type { Schema } from '../schema/types'
import type { TxTableInput } from './types'

/** Few enough rows that every padlock fits on screen. */
export const TX_ROW_LIMIT = 20

/** The project's tables as playground tables: the first `limit` generated rows of each. */
export function toTxTables(
  schema: Schema,
  dataset: Dataset,
  limit: number = TX_ROW_LIMIT,
): TxTableInput[] {
  return schema.tables.map((table) => {
    const data = dataset.tables.find((candidate) => candidate.tableId === table.id)
    const count = Math.min(limit, data?.rowCount ?? 0)
    const rows = Array.from({ length: count }, (_, row) =>
      table.columns.map((column) => data?.columns[column.id]?.[row] ?? null),
    )
    return { name: table.name, columns: table.columns.map((column) => column.name), rows }
  })
}
