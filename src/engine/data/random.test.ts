import { describe, expect, it } from 'vitest'
import { createRandom, hashString, sampleDistinct, shuffle } from './random'

const draw = (seed: number, key: string, n = 5) => {
  const random = createRandom(seed, key)
  return Array.from({ length: n }, () => random.next())
}

describe('createRandom', () => {
  it('repeats the same stream for the same seed and key', () => {
    expect(draw(1, 'orders.status')).toEqual(draw(1, 'orders.status'))
  })

  it('gives independent streams for other seeds and keys', () => {
    expect(draw(1, 'orders.status')).not.toEqual(draw(2, 'orders.status'))
    expect(draw(1, 'orders.status')).not.toEqual(draw(1, 'orders.total'))
  })

  it('keeps int() inside its inclusive bounds and reaches both ends', () => {
    const random = createRandom(3, 'int')
    const seen = new Set(Array.from({ length: 2000 }, () => random.int(1, 6)))
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('favours low indexes with realistic skew', () => {
    const random = createRandom(4, 'skew')
    const low = (skew: 'even' | 'realistic') =>
      Array.from({ length: 10_000 }, () => random.index(100, skew)).filter((i) => i < 10).length
    expect(low('even')).toBeLessThan(1300)
    expect(low('realistic')).toBeGreaterThan(4000)
  })
})

describe('sampleDistinct', () => {
  it('returns distinct values inside the range', () => {
    const sample = sampleDistinct(createRandom(5, 's'), 1_000_000, 1000)
    expect(sample).toHaveLength(1000)
    expect(new Set(sample).size).toBe(1000)
    expect(sample.every((n) => Number.isInteger(n) && n >= 0 && n < 1_000_000)).toBe(true)
  })

  it('returns a permutation when it takes the whole range', () => {
    const sample = sampleDistinct(createRandom(6, 's'), 50, 50)
    expect([...sample].sort((a, b) => a - b)).toEqual(Array.from({ length: 50 }, (_, i) => i))
  })
})

describe('shuffle and hashString', () => {
  it('shuffles reproducibly without losing items', () => {
    const a = shuffle(createRandom(7, 'x'), [1, 2, 3, 4, 5, 6, 7, 8])
    const b = shuffle(createRandom(7, 'x'), [1, 2, 3, 4, 5, 6, 7, 8])
    expect(a).toEqual(b)
    expect([...a].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('hashes to a stable unsigned 32-bit integer', () => {
    expect(hashString('joindb')).toBe(hashString('joindb'))
    expect(hashString('joindb')).toBeGreaterThanOrEqual(0)
    expect(hashString('joindb')).toBeLessThanOrEqual(0xffff_ffff)
  })
})
