import type { Skew } from './types'

export type Random = {
  /** A float in [0, 1). */
  next: () => number
  /** An integer in [min, max], both inclusive. */
  int: (min: number, max: number) => number
  /** An index in [0, size). With `realistic` skew, low indexes are far more likely. */
  index: (size: number, skew: Skew) => number
  /** A 32-bit integer, used to seed other generators such as faker. */
  uint32: () => number
}

/**
 * How strongly `realistic` skew favours low indexes. With 3, the top 1% of values get about 22%
 * of the rows and the top 10% get about 46%: a few popular values, many rare ones.
 */
const SKEW_POWER = 3

/** FNV-1a: a small, fast, stable string hash. Not for security. */
export function hashString(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/**
 * A seeded random stream. Each key (for example `orders.status`) gets its own independent stream,
 * so changing one column's settings never changes another column's values.
 */
export function createRandom(seed: number, ...keys: string[]): Random {
  let state = hashString(`${seed >>> 0}\u0000${keys.join('\u0000')}`)

  // mulberry32: tiny and good enough for test data.
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }

  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    index: (size, skew) =>
      Math.floor(size * (skew === 'realistic' ? next() ** SKEW_POWER : next())),
    uint32: () => Math.floor(next() * 4_294_967_296),
  }
}

/** Shuffles in place (Fisher-Yates). */
export function shuffle<T>(random: Random, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = random.int(0, i)
    const a = items[i] as T
    items[i] = items[j] as T
    items[j] = a
  }
  return items
}

/**
 * `count` distinct integers from [0, size), in random order. Floyd's algorithm: O(count) time and
 * memory however large `size` is. The caller makes sure `count <= size`.
 */
export function sampleDistinct(random: Random, size: number, count: number): number[] {
  const chosen = new Set<number>()
  for (let j = size - count; j < size; j += 1) {
    const candidate = random.int(0, j)
    chosen.add(chosen.has(candidate) ? j : candidate)
  }
  return shuffle(random, [...chosen])
}
