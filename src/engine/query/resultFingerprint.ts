import type { Value } from '../data/types'
import { valueKey } from '../data/valueKey'

/**
 * A short id for a result's rows as a multiset: the same rows in any order give the same id, so
 * two queries can be checked for returning the same answer without sending every row back.
 */
export function resultFingerprint(columns: readonly string[], rows: readonly Value[][]): string {
  const lines = rows.map((row) => row.map(valueKey).join('\u0001')).sort()
  // FNV-1a, 32-bit: plenty to tell different results apart, and cheap.
  let hash = 0x811c9dc5
  const text = `${columns.length}\u0002${lines.join('\u0002')}`
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return `${rows.length}:${hash.toString(16).padStart(8, '0')}`
}
