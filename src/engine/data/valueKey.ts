import type { Value } from './types'

/** A string key for one part of a composite key. Keeps 1 and '1' apart. */
export function valueKey(value: Value): string {
  return `${typeof value}:${String(value)}`
}
