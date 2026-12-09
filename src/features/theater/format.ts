import type { Value } from '../../engine/data/types'

export function formatCount(count: number): string {
  return count.toLocaleString('en-US')
}

export function formatCell(value: Value): string {
  if (value === null) return 'NULL'
  if (typeof value === 'number' && !Number.isInteger(value)) {
    return value.toLocaleString('en-US', { maximumFractionDigits: 4, useGrouping: false })
  }
  return String(value)
}
