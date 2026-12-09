import type { Schema } from '../schema/types'
import { clampRowCount, resolveRowCount } from './defaults'
import { emptyRecord } from './ownEntry'

/** The row count of the biggest table under the current settings. */
export function largestTableRows(schema: Schema, rowCounts: Record<string, number>): number {
  return Math.max(0, ...schema.tables.map((table) => resolveRowCount(rowCounts, table.id)))
}

/**
 * Row counts with the biggest table at `largest` and every other table scaled by the same factor,
 * so the data keeps its shape (more order items than orders, more orders than customers) as it
 * grows. Counts stay inside the generator's limits.
 */
export function scaleRowCounts(
  schema: Schema,
  rowCounts: Record<string, number>,
  largest: number,
): Record<string, number> {
  const current = largestTableRows(schema, rowCounts)
  const factor = current > 0 ? largest / current : 1
  const scaled = emptyRecord<number>()
  for (const table of schema.tables) {
    scaled[table.id] = clampRowCount(resolveRowCount(rowCounts, table.id) * factor)
  }
  return scaled
}
