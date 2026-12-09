import type { Schema } from '../schema/types'
import { resolveGenerator } from './defaults'
import { ownEntry } from './ownEntry'
import type { DataConfig, Dataset, GeneratorKind, Value } from './types'

export type Bar = { label: string; count: number }

/** What a column's mini chart shows. Small enough to send from a worker for every column. */
export type Distribution =
  | { kind: 'histogram'; bars: Bar[]; min: string; max: string }
  | { kind: 'top'; bars: Bar[]; other: number }
  | { kind: 'unique' }
  | { kind: 'empty' }

export type ColumnSummary = {
  columnId: string
  generator: GeneratorKind
  distinct: number
  nulls: number
  distribution: Distribution
}

export type TableSummary = {
  tableId: string
  name: string
  requestedRowCount: number
  rowCount: number
  /** Column ids, in the order of `preview` cells. */
  columnIds: string[]
  /** The first rows, row-oriented, for the preview table. */
  preview: Value[][]
  columns: ColumnSummary[]
}

export type DatasetSummary = {
  /** Fill order: parents before children. */
  tables: TableSummary[]
  totalRows: number
}

const MAX_BINS = 12
const MAX_TOP = 8

export function summarizeDataset(
  schema: Schema,
  config: DataConfig,
  dataset: Dataset,
  previewRows: number,
): DatasetSummary {
  const tables = dataset.tables.flatMap((data): TableSummary[] => {
    const table = schema.tables.find((candidate) => candidate.id === data.tableId)
    if (!table) return []
    const columnIds = table.columns.map((column) => column.id)
    const preview = Array.from({ length: Math.min(previewRows, data.rowCount) }, (_, row) =>
      columnIds.map((id) => data.columns[id]?.[row] ?? null),
    )
    const columns = table.columns.map((column) => {
      const generator = resolveGenerator(table, column, ownEntry(config.generators, column.id)).kind
      return summarizeColumn(column.id, generator, data.columns[column.id] ?? [])
    })
    return [
      {
        tableId: data.tableId,
        name: data.name,
        requestedRowCount: data.requestedRowCount,
        rowCount: data.rowCount,
        columnIds,
        preview,
        columns,
      },
    ]
  })
  return { tables, totalRows: tables.reduce((sum, table) => sum + table.rowCount, 0) }
}

export function summarizeColumn(
  columnId: string,
  generator: GeneratorKind,
  values: readonly Value[],
): ColumnSummary {
  // Values are primitives, so a Map keeps 1 and '1' apart without building string keys.
  const counts = new Map<Value, number>()
  let nulls = 0
  for (const value of values) {
    if (value === null) nulls += 1
    else counts.set(value, (counts.get(value) ?? 0) + 1)
  }

  const present = values.length - nulls
  const base = { columnId, generator, distinct: counts.size, nulls }
  if (present === 0) return { ...base, distribution: { kind: 'empty' } }
  if (present > 1 && counts.size === present) return { ...base, distribution: { kind: 'unique' } }

  const entries = Array.from(counts, ([value, count]) => ({ value, count }))
  if (generator === 'number' || generator === 'date') {
    const histogram = histogramOf(entries, generator === 'date')
    if (histogram) return { ...base, distribution: histogram }
  }

  entries.sort((a, b) => b.count - a.count)
  const bars = entries
    .slice(0, MAX_TOP)
    .map(({ value, count }) => ({ label: String(value), count }))
  const shown = bars.reduce((sum, bar) => sum + bar.count, 0)
  return { ...base, distribution: { kind: 'top', bars, other: present - shown } }
}

/** Equal-width bins over the value range; one bar per value when there are only a few. */
function histogramOf(
  entries: readonly { value: Value; count: number }[],
  isDate: boolean,
): Distribution | null {
  const points = entries.flatMap(({ value, count }) => {
    const x = isDate ? dateToMs(value) : typeof value === 'number' ? value : null
    return x === null ? [] : [{ x, count }]
  })
  if (points.length === 0) return null
  points.sort((a, b) => a.x - b.x)
  const format = (x: number) => (isDate ? formatDay(x) : formatNumber(x))
  const min = points[0]?.x ?? 0
  const max = points.at(-1)?.x ?? 0

  if (points.length <= MAX_BINS) {
    const bars = points.map(({ x, count }) => ({ label: format(x), count }))
    return { kind: 'histogram', bars, min: format(min), max: format(max) }
  }

  const width = (max - min) / MAX_BINS
  const bars = Array.from({ length: MAX_BINS }, (_, i) => ({
    label: `${format(min + i * width)} – ${format(min + (i + 1) * width)}`,
    count: 0,
  }))
  for (const { x, count } of points) {
    const bin = Math.min(MAX_BINS - 1, Math.floor((x - min) / width))
    const bar = bars[bin]
    if (bar) bar.count += count
  }
  return { kind: 'histogram', bars, min: format(min), max: format(max) }
}

function dateToMs(value: Value): number | null {
  if (typeof value !== 'string') return null
  const ms = Date.parse(`${value.replace(' ', 'T')}${value.length > 10 ? 'Z' : 'T00:00:00Z'}`)
  return Number.isNaN(ms) ? null : ms
}

function formatDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

function formatNumber(x: number): string {
  return Number.isInteger(x)
    ? x.toLocaleString('en-US')
    : x.toLocaleString('en-US', { maximumFractionDigits: 2 })
}
