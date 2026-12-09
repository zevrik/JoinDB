import type { CSSProperties } from 'react'

/** Gives an element its query's series colour as `--series`, for its CSS to use. */
export function seriesStyle(slot: number): CSSProperties {
  return { '--series': `var(--color-series-${slot})` } as CSSProperties
}

export const queryName = (slot: number) => `Q${slot}`
