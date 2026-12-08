import type { IdFactory } from '../engine/schema/types'

/** Deterministic ids for tests: `id-1`, `id-2`, ... */
export function sequentialIds(prefix = 'id'): IdFactory {
  let n = 0
  return () => {
    n += 1
    return `${prefix}-${n}`
  }
}
