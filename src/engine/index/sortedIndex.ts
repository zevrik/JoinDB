import type { Value } from '../data/types'
import { isNumericText } from '../query/sqlValues'

/** A key as the index stores it: booleans become 1 and 0, as SQL compares them. */
export type IndexKey = number | string

/**
 * What the index's non-null keys are. A seek needs one kind, so its binary search orders keys the
 * same way SQL's comparisons do.
 */
export type KeyKind = 'numeric' | 'text' | 'mixed' | 'empty'

/**
 * A single-column index: the non-null keys in order, each with its row id, ties broken by row id.
 * This is the leaf level of a B-tree; a binary search stands in for walking down from the root.
 */
export type SortedIndex = {
  name: string
  columnId: string
  kind: KeyKind
  keys: IndexKey[]
  rowIds: number[]
  /** Rows whose key is NULL. They are stored, but no comparison ever matches them. */
  nullCount: number
  distinctKeys: number
}

export type Bound = { key: IndexKey; inclusive: boolean }

/** Keys between `lower` and `upper`; a missing bound is open. */
export type KeyRange = { lower: Bound | null; upper: Bound | null }

export function buildIndex(name: string, columnId: string, values: readonly Value[]): SortedIndex {
  const entries: { key: IndexKey; rowId: number }[] = []
  let numbers = 0
  values.forEach((value, rowId) => {
    if (value === null) return
    const key = typeof value === 'boolean' ? (value ? 1 : 0) : value
    if (typeof key === 'number') numbers += 1
    entries.push({ key, rowId })
  })
  const kind: KeyKind =
    entries.length === 0
      ? 'empty'
      : numbers === entries.length
        ? 'numeric'
        : numbers === 0
          ? 'text'
          : 'mixed'
  entries.sort((a, b) => compareKeys(a.key, b.key) || a.rowId - b.rowId)

  let distinctKeys = 0
  entries.forEach((entry, index) => {
    if (index === 0 || compareKeys(entries[index - 1]?.key ?? entry.key, entry.key) !== 0)
      distinctKeys += 1
  })
  return {
    name,
    columnId,
    kind,
    keys: entries.map((entry) => entry.key),
    rowIds: entries.map((entry) => entry.rowId),
    nullCount: values.length - entries.length,
    distinctKeys,
  }
}

/** Numbers before text, as in `sortCompare`; only one kind is ever searched. */
function compareKeys(a: IndexKey, b: IndexKey): number {
  if (typeof a !== typeof b) return typeof a === 'number' ? -1 : 1
  return a < b ? -1 : a > b ? 1 : 0
}

/**
 * Turns a value compared with the indexed column into a key the index can search for, following
 * `compareNonNull`: numeric text compares as a number against numbers, and any other text is
 * greater than every number. `none` means nothing can match (a NULL operand, or an empty index);
 * `unusable` means the index order cannot answer the comparison, so the rows must be checked one
 * by one.
 */
export function toIndexKey(kind: KeyKind, value: Value): IndexKey | 'none' | 'unusable' {
  if (value === null || kind === 'empty') return 'none'
  const key = typeof value === 'boolean' ? (value ? 1 : 0) : value
  if (kind === 'numeric') {
    if (typeof key === 'number') return key
    return isNumericText(key) ? Number(key) : Number.POSITIVE_INFINITY
  }
  if (kind === 'text') return typeof key === 'string' ? key : 'unusable'
  return 'unusable'
}

/**
 * The row ids whose key lies in `range`, in key order. Every key comparison is reported through
 * `count`: the binary search down to the first key, then one check per entry against the upper
 * bound, as a B-tree range scan does.
 */
export function seekRange(index: SortedIndex, range: KeyRange, count: () => void): number[] {
  const { keys, rowIds } = index
  let low = 0
  let high = keys.length
  if (range.lower) {
    const { key, inclusive } = range.lower
    while (low < high) {
      const middle = (low + high) >>> 1
      count()
      const order = compareKeys(keys[middle] ?? key, key)
      if (order < 0 || (order === 0 && !inclusive)) low = middle + 1
      else high = middle
    }
  }

  const found: number[] = []
  for (let position = low; position < keys.length; position += 1) {
    const key = keys[position]
    if (key === undefined) break
    if (range.upper) {
      count()
      const order = compareKeys(key, range.upper.key)
      if (order > 0 || (order === 0 && !range.upper.inclusive)) break
    }
    found.push(rowIds[position] ?? -1)
  }
  return found
}

/** How many keys lie in `range`, without counting the work: the planner's statistics. */
export function countInRange(index: SortedIndex, range: KeyRange): number {
  return seekRange(index, range, () => {}).length
}
