import type { Dataset, Value } from '../data/types'
import type { Schema } from '../schema/types'
import { checkFd, joinBack, suggestFds, type JoinBack, type TableRows } from './dataChecks'
import type { Fd } from './types'

/** Enough rows to watch a split happen without a wall of data. */
export const SAMPLE_ROWS = 8

export type FdCheckView = {
  fd: Fd
  holds: boolean
  /** The two rows that break it, when it does not hold. */
  counterexample: [Value[], Value[]] | null
}

export type DataReport = {
  /** The first rows, for drawing the tables. */
  sample: TableRows
  rowCount: number
  checks: FdCheckView[]
  suggestions: Fd[]
  /** For each split, whether its tables join back to exactly the original rows. */
  joinBacks: JoinBack[]
}

/**
 * Everything the helper learns from the rows: which dependencies hold, which ones the data
 * suggests, and whether each split is lossless on this data.
 */
export function reportOnData(
  table: TableRows,
  fds: readonly Fd[],
  splits: readonly (readonly (readonly string[])[])[],
): DataReport {
  const checks = fds.map((fd): FdCheckView => {
    const check = checkFd(fd, table)
    if (check.holds) return { fd, holds: true, counterexample: null }
    const [first, second] = check.rows
    return {
      fd,
      holds: false,
      counterexample: [[...(table.rows[first] ?? [])], [...(table.rows[second] ?? [])]],
    }
  })
  return {
    sample: { columns: table.columns, rows: table.rows.slice(0, SAMPLE_ROWS) },
    rowCount: table.rows.length,
    checks,
    suggestions: suggestFds(table),
    joinBacks: splits.map((relations) => joinBack(table, relations)),
  }
}

/** One generated table as rows by column name. */
export function tableRowsOf(schema: Schema, dataset: Dataset, tableId: string): TableRows {
  const table = schema.tables.find((candidate) => candidate.id === tableId)
  if (!table) throw new Error('That table is no longer in the schema.')
  const data = dataset.tables.find((candidate) => candidate.tableId === tableId)
  const rows = Array.from({ length: data?.rowCount ?? 0 }, (_, row) =>
    table.columns.map((column) => data?.columns[column.id]?.[row] ?? null),
  )
  return { columns: table.columns.map((column) => column.name), rows }
}
