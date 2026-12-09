import { describe, expect, it } from 'vitest'
import { estimateIndexCost } from './indexCost'

describe('estimateIndexCost', () => {
  it('sizes an integer index as a PostgreSQL B-tree would', () => {
    const cost = estimateIndexCost(
      'INTEGER',
      Array.from({ length: 1000 }, (_, i) => i),
    )
    // 4-byte key + 6-byte pointer + 8-byte header = 18 bytes; 409 entries fit a 90% full page.
    expect(cost).toEqual({
      entries: 1000,
      keyBytes: 4,
      bytes: 4 * 8192,
      pages: 4,
      height: 2,
      buildComparisons: 10_000,
      insertComparisons: 10,
      insertPageWrites: 1,
    })
  })

  it('measures text keys from the data', () => {
    expect(estimateIndexCost('VARCHAR(50)', ['abcd', 'ab', null]).keyBytes).toBe(4)
    expect(estimateIndexCost('BIGINT', [1]).keyBytes).toBe(8)
    expect(estimateIndexCost('BOOLEAN', []).pages).toBe(1)
  })
})
