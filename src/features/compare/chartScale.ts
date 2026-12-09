/** The Break-it slider's range of biggest-table sizes. */
export const SLIDER_MIN_ROWS = 1_000
export const SLIDER_MAX_ROWS = 10_000_000

export type LogScale = {
  /** Data value to pixel. */
  map: (value: number) => number
  /** Pixel to data value. */
  invert: (pixel: number) => number
}

const log = (value: number) => Math.log10(Math.max(value, 1e-300))

/** A logarithmic scale from `domain` (both ends > 0) onto `range`. */
export function logScale(
  domain: readonly [number, number],
  range: readonly [number, number],
): LogScale {
  const [d0, d1] = [log(domain[0]), log(domain[1])]
  const [r0, r1] = range
  const span = d1 - d0 || 1
  const pixels = r1 - r0 || 1
  return {
    map: (value) => r0 + ((log(value) - d0) / span) * pixels,
    invert: (pixel) => 10 ** (d0 + ((pixel - r0) / pixels) * span),
  }
}

/** Whole powers of ten around the values, so the axis starts and ends on a tick. */
export function decadeDomain(values: readonly number[]): [number, number] {
  const positive = values.filter((value) => value > 0 && Number.isFinite(value))
  if (positive.length === 0) return [1, 10]
  const low = Math.floor(Math.log10(Math.min(...positive)))
  const high = Math.ceil(Math.log10(Math.max(...positive)))
  return [10 ** low, 10 ** Math.max(high, low + 1)]
}

/** Powers of ten inside the domain, thinned so at most `maxTicks` are labelled. */
export function decadeTicks(domain: readonly [number, number], maxTicks = 7): number[] {
  const low = Math.round(Math.log10(domain[0]))
  const high = Math.round(Math.log10(domain[1]))
  const step = Math.max(1, Math.ceil((high - low + 1) / maxTicks))
  const ticks: number[] = []
  for (let power = low; power <= high; power += step) ticks.push(10 ** power)
  return ticks
}

/** Slider position in [0, 1] to rows, on a log scale so each decade gets the same travel. */
export function sliderToRows(position: number): number {
  const t = Math.min(1, Math.max(0, position))
  const exponent = Math.log10(SLIDER_MIN_ROWS) + t * Math.log10(SLIDER_MAX_ROWS / SLIDER_MIN_ROWS)
  return Math.round(10 ** exponent)
}

export function rowsToSlider(rows: number): number {
  const clamped = Math.min(SLIDER_MAX_ROWS, Math.max(SLIDER_MIN_ROWS, rows))
  return Math.log10(clamped / SLIDER_MIN_ROWS) / Math.log10(SLIDER_MAX_ROWS / SLIDER_MIN_ROWS)
}

const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹'
const UNITS = [
  { size: 1e12, suffix: 'T' },
  { size: 1e9, suffix: 'B' },
  { size: 1e6, suffix: 'M' },
  { size: 1e3, suffix: 'K' },
] as const

/** Short counts for axes and readouts: 950, 12K, 3.4M, 1.2B, and 1.6 × 10²² past trillions. */
export function formatCompact(value: number): string {
  if (!Number.isFinite(value)) return '∞'
  const rounded = Math.round(value)
  if (Math.abs(rounded) < 1000) return String(rounded)
  if (Math.abs(value) >= 1e15) {
    const exponent = Math.floor(Math.log10(Math.abs(value)))
    const mantissa = Number((value / 10 ** exponent).toPrecision(2))
    const power = [...String(exponent)].map((digit) => SUPERSCRIPT[Number(digit)] ?? '').join('')
    return `${mantissa === 1 ? '' : `${mantissa} × `}10${power}`
  }
  // Pick the unit after rounding, so 999,600 reads 1M rather than 1000K.
  for (const unit of UNITS) {
    const digits = Number((value / unit.size).toPrecision(3))
    if (Math.abs(digits) >= 1) return `${digits}${unit.suffix}`
  }
  return String(rounded)
}
