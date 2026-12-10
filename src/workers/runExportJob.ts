import { resolveRowCount } from '../engine/data/defaults'
import { datasetToSql, tableToCsv } from '../engine/data/exportData'
import { generateDataset } from '../engine/data/generateDataset'
import type { ExportRequest, ExportResponse } from './exportProtocol'

/** Past this many rows the file gets too big for a browser download to be pleasant. */
export const MAX_EXPORT_ROWS = 1_000_000

/** The worker's whole job, kept free of worker APIs so it runs in tests too. */
export function runExportJob(request: ExportRequest): ExportResponse {
  const { id, schema, config, format } = request
  try {
    const counted =
      format.kind === 'csv'
        ? [resolveRowCount(config.rowCounts, format.tableId)]
        : schema.tables.map((table) => resolveRowCount(config.rowCounts, table.id))
    const rows = counted.reduce((sum, count) => sum + count, 0)
    if (rows > MAX_EXPORT_ROWS) {
      return {
        id,
        ok: false,
        message: `That is ${rows.toLocaleString('en-US')} rows, more than the ${MAX_EXPORT_ROWS.toLocaleString('en-US')} an export can hold. Lower the row counts in the Data tab.`,
      }
    }

    const { dataset } = generateDataset(schema, config)
    if (format.kind === 'sql') {
      return { id, ok: true, result: { text: datasetToSql(schema, dataset), rows } }
    }
    const table = schema.tables.find((candidate) => candidate.id === format.tableId)
    const data = dataset.tables.find((candidate) => candidate.tableId === format.tableId)
    if (!table || !data) return { id, ok: false, message: 'That table no longer exists.' }
    return { id, ok: true, result: { text: tableToCsv(table, data), rows: data.rowCount } }
  } catch (error) {
    return { id, ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}
