import { typeAffinity } from '../data/columnTypes'
import type { Value } from '../data/types'

/**
 * Sizes follow a PostgreSQL B-tree: 8 KB pages filled to 90%, and per entry the key, a 6-byte row
 * pointer and an 8-byte entry header. These are estimates for comparing indexes, not measurements.
 */
const PAGE_BYTES = 8192
const FILL_FACTOR = 0.9
const ROW_POINTER_BYTES = 6
const ENTRY_HEADER_BYTES = 8
/** Values looked at to measure text keys; enough for a stable average. */
const SAMPLE_SIZE = 5000

export type IndexCost = {
  entries: number
  /** Average bytes one key takes. */
  keyBytes: number
  bytes: number
  pages: number
  /** Levels from the root down to the leaves. */
  height: number
  /** Comparisons to build the index by sorting every key. */
  buildComparisons: number
  /** Extra work every INSERT now does to keep the index in order. */
  insertComparisons: number
  insertPageWrites: number
}

/** The storage and upkeep an index on this column would cost. */
export function estimateIndexCost(dataType: string, values: readonly Value[]): IndexCost {
  const entries = values.length
  const keyBytes = averageKeyBytes(dataType, values)
  const entryBytes = keyBytes + ROW_POINTER_BYTES + ENTRY_HEADER_BYTES
  const perPage = Math.max(2, Math.floor((PAGE_BYTES * FILL_FACTOR) / entryBytes))
  const leafPages = Math.max(1, Math.ceil(entries / perPage))

  let pages = leafPages
  let level = leafPages
  let height = 1
  while (level > 1) {
    level = Math.ceil(level / perPage)
    pages += level
    height += 1
  }

  const log2 = entries > 1 ? Math.ceil(Math.log2(entries)) : 1
  return {
    entries,
    keyBytes,
    bytes: pages * PAGE_BYTES,
    pages,
    height,
    buildComparisons: entries > 1 ? entries * log2 : 0,
    insertComparisons: log2,
    // The leaf the new key goes into; a full page splits now and then, which this leaves out.
    insertPageWrites: 1,
  }
}

function averageKeyBytes(dataType: string, values: readonly Value[]): number {
  switch (typeAffinity(dataType)) {
    case 'boolean':
      return 1
    case 'date':
      return 4
    case 'timestamp':
    case 'decimal':
      return 8
    case 'uuid':
      return 16
    case 'integer':
      return /BIG/i.test(dataType) ? 8 : 4
    case 'text':
      return averageTextBytes(values)
  }
}

function averageTextBytes(values: readonly Value[]): number {
  const encoder = new TextEncoder()
  let total = 0
  let counted = 0
  const step = Math.max(1, Math.floor(values.length / SAMPLE_SIZE))
  for (let index = 0; index < values.length; index += step) {
    const value = values[index]
    if (value === null || value === undefined) continue
    total += encoder.encode(String(value)).length
    counted += 1
  }
  // A short text value carries a 1-byte length header.
  return counted === 0 ? 1 : Math.round(total / counted) + 1
}
