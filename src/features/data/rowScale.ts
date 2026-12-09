import { MAX_ROWS, MIN_ROWS } from '../../engine/data/types'

/** The row slider's resolution. Positions map to row counts on a log scale. */
export const SLIDER_STEPS = 1000

const LOG_MIN = Math.log10(MIN_ROWS)
const LOG_MAX = Math.log10(MAX_ROWS)

/** Rounds to two significant digits, so the slider lands on 10,000 rather than 10,023. */
export function niceRowCount(count: number): number {
  if (count <= MIN_ROWS) return MIN_ROWS
  const magnitude = 10 ** (Math.floor(Math.log10(count)) - 1)
  return Math.min(MAX_ROWS, Math.round(count / magnitude) * magnitude)
}

export function sliderToRows(position: number): number {
  const fraction = Math.min(1, Math.max(0, position / SLIDER_STEPS))
  return niceRowCount(10 ** (LOG_MIN + fraction * (LOG_MAX - LOG_MIN)))
}

export function rowsToSlider(count: number): number {
  const clamped = Math.min(MAX_ROWS, Math.max(MIN_ROWS, count))
  return Math.round(((Math.log10(clamped) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * SLIDER_STEPS)
}

export function formatCount(count: number): string {
  return count.toLocaleString('en-US')
}
