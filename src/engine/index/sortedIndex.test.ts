import { describe, expect, it } from 'vitest'
import { buildIndex, countInRange, seekRange, toIndexKey } from './sortedIndex'

describe('buildIndex', () => {
  it('orders keys, breaks ties by row id and keeps NULLs out of the searchable keys', () => {
    const index = buildIndex('idx_t_n', 'n', [3, null, 1, 3, 2, null, 1])
    expect(index.kind).toBe('numeric')
    expect(index.keys).toEqual([1, 1, 2, 3, 3])
    expect(index.rowIds).toEqual([2, 6, 4, 0, 3])
    expect(index.nullCount).toBe(2)
    expect(index.distinctKeys).toBe(3)
  })

  it('stores booleans as 1 and 0, and tells numeric, text, mixed and empty columns apart', () => {
    expect(buildIndex('i', 'c', [true, false, true]).keys).toEqual([0, 1, 1])
    expect(buildIndex('i', 'c', ['b', 'a']).kind).toBe('text')
    expect(buildIndex('i', 'c', ['b', 1]).kind).toBe('mixed')
    expect(buildIndex('i', 'c', [null, null]).kind).toBe('empty')
  })
})

describe('seekRange', () => {
  const index = buildIndex('i', 'c', [5, 1, 3, 3, 9, 7, 3])

  it('finds an exact key with a binary search, then checks each entry against the end', () => {
    let comparisons = 0
    const rows = seekRange(
      index,
      { lower: { key: 3, inclusive: true }, upper: { key: 3, inclusive: true } },
      () => (comparisons += 1),
    )
    expect(rows).toEqual([2, 3, 6])
    // 3 steps down 7 keys, then 3 matches and the first key past the end.
    expect(comparisons).toBe(3 + 4)
  })

  it('handles open, exclusive and empty ranges', () => {
    const none = () => {}
    expect(seekRange(index, { lower: { key: 3, inclusive: false }, upper: null }, none)).toEqual([
      0, 5, 4,
    ])
    expect(seekRange(index, { lower: null, upper: { key: 3, inclusive: false } }, none)).toEqual([
      1,
    ])
    expect(countInRange(index, { lower: { key: 10, inclusive: true }, upper: null })).toBe(0)
  })
})

describe('toIndexKey', () => {
  it('follows SQL comparison rules for a numeric column', () => {
    expect(toIndexKey('numeric', 7)).toBe(7)
    expect(toIndexKey('numeric', '7')).toBe(7)
    expect(toIndexKey('numeric', true)).toBe(1)
    // Text that is not a number compares greater than every number.
    expect(toIndexKey('numeric', 'abc')).toBe(Number.POSITIVE_INFINITY)
    expect(toIndexKey('numeric', null)).toBe('none')
  })

  it('gives up on a number against a text column, where order cannot answer', () => {
    expect(toIndexKey('text', 'paid')).toBe('paid')
    expect(toIndexKey('text', 5)).toBe('unusable')
    expect(toIndexKey('mixed', 5)).toBe('unusable')
    expect(toIndexKey('empty', 5)).toBe('none')
  })
})
