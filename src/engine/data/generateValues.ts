import { base, en, Faker } from '@faker-js/faker'
import { isNumericAffinity, type TypeAffinity } from './columnTypes'
import { DEFAULT_DATE_RANGE } from './defaults'
import { FAKE_PRESETS, withSuffix } from './fakePresets'
import { ownEntry } from './ownEntry'
import { sampleDistinct, type Random } from './random'
import type { FakePreset, GeneratorSpec, Value } from './types'

/** Every generator except `foreignKey`, which needs the parent table's values. */
export type ValueSpec = Exclude<GeneratorSpec, { kind: 'foreignKey' }>

export type ValueContext = {
  count: number
  random: Random
  /** PRIMARY KEY or UNIQUE: no value may repeat. */
  unique: boolean
  affinity: TypeAffinity
}

export type GeneratedValues = {
  values: Value[]
  /** Set when the settings cannot be met, e.g. a UNIQUE column with too few possible values. */
  problem?: string
}

const DAY_MS = 86_400_000
const DAY_SECONDS = 86_400
const MAX_DECIMALS = 6

export function generateValues(spec: ValueSpec, context: ValueContext): GeneratedValues {
  switch (spec.kind) {
    case 'sequence':
      return { values: Array.from({ length: context.count }, (_, i) => spec.start + i) }
    case 'number':
      return numberValues(spec, context)
    case 'date':
      return dateValues(spec, context)
    case 'pick':
      return pickValues(spec, context)
    case 'boolean':
      return booleanValues(context)
    case 'uuid':
      return { values: Array.from({ length: context.count }, () => uuid(context.random)) }
    case 'fake':
      return fakeValues(spec.preset, context)
  }
}

/**
 * Draws `count` indexes from [0, size). Unique columns sample without repeats when the range is
 * big enough; otherwise the problem is reported and values may repeat.
 */
function drawIndexes(
  size: number,
  context: ValueContext,
  draw: () => number,
  describeRange: string,
): { indexes: number[]; problem?: string } {
  const { count, unique, random } = context
  if (unique && size >= count) return { indexes: sampleDistinct(random, size, count) }
  const indexes = Array.from({ length: count }, draw)
  if (!unique) return { indexes }
  return {
    indexes,
    problem: `It must be unique, but ${describeRange} has only ${size.toLocaleString('en-US')} possible values for ${count.toLocaleString('en-US')} rows. Widen it or lower the row count.`,
  }
}

function numberValues(
  spec: Extract<ValueSpec, { kind: 'number' }>,
  context: ValueContext,
): GeneratedValues {
  const decimals = Math.min(MAX_DECIMALS, Math.max(0, Math.round(spec.decimals || 0)))
  const scale = 10 ** decimals
  const low = Math.min(spec.min, spec.max)
  const high = Math.max(spec.min, spec.max)
  if (!Number.isFinite(low) || !Number.isFinite(high)) {
    return {
      values: Array.from({ length: context.count }, () => null),
      problem: 'Set a minimum and maximum.',
    }
  }
  // Rounded, not floored: (0.3 - 0.1) * 10 is 1.9999… in floating point.
  const size = Math.round((high - low) * scale) + 1
  const { indexes, problem } = drawIndexes(
    size,
    context,
    () => context.random.index(size, spec.skew),
    `the range ${low}–${high}`,
  )
  const values = indexes.map((index) =>
    decimals === 0 ? low + index : Number((low + index / scale).toFixed(decimals)),
  )
  return { values, problem }
}

function dateValues(
  spec: Extract<ValueSpec, { kind: 'date' }>,
  context: ValueContext,
): GeneratedValues {
  let from = parseIsoDay(spec.from)
  let to = parseIsoDay(spec.to)
  let problem: string | undefined
  if (from === null || to === null) {
    from = parseIsoDay(DEFAULT_DATE_RANGE.from) ?? 0
    to = parseIsoDay(DEFAULT_DATE_RANGE.to) ?? 0
    problem = `Set both dates; using ${DEFAULT_DATE_RANGE.from} to ${DEFAULT_DATE_RANGE.to} for now.`
  }
  const firstDay = Math.min(from, to)
  const days = Math.abs(to - from) + 1
  const withTime = context.affinity === 'timestamp'
  const size = withTime ? days * DAY_SECONDS : days

  const drawn = drawIndexes(size, context, () => context.random.int(0, size - 1), 'the date range')
  const values = drawn.indexes.map((index) =>
    withTime
      ? formatTimestamp((firstDay * DAY_SECONDS + index) * 1000)
      : formatDate((firstDay + index) * DAY_MS),
  )
  return { values, problem: problem ?? drawn.problem }
}

function pickValues(
  spec: Extract<ValueSpec, { kind: 'pick' }>,
  context: ValueContext,
): GeneratedValues {
  const options = spec.values
    .map((value) => value.trim())
    .filter((value) => value !== '')
    .map((value) => toTypedValue(value, context.affinity))
  if (options.length === 0) {
    return {
      values: Array.from({ length: context.count }, () => null),
      problem: 'Add at least one value to pick from.',
    }
  }
  const { indexes, problem } = drawIndexes(
    options.length,
    context,
    () => context.random.index(options.length, spec.skew),
    'the list',
  )
  return { values: indexes.map((index) => options[index] ?? null), problem }
}

function booleanValues(context: ValueContext): GeneratedValues {
  const { indexes, problem } = drawIndexes(
    2,
    context,
    () => context.random.int(0, 1),
    'true / false',
  )
  return { values: indexes.map((index) => index === 1), problem }
}

function fakeValues(preset: FakePreset, context: ValueContext): GeneratedValues {
  const faker = new Faker({ locale: [en, base] })
  faker.seed(context.random.uint32())
  // The preset name comes from saved settings: only a real preset may pick the function to call.
  const definition = ownEntry(FAKE_PRESETS, preset)
  if (!definition) {
    return {
      values: Array.from({ length: context.count }, () => null),
      problem: `unknown fake data preset "${String(preset)}"`,
    }
  }
  const { generate } = definition
  const values: Value[] = []
  const seen = new Set<string>()

  for (let i = 0; i < context.count; i += 1) {
    let value = generate(faker)
    if (context.unique) {
      // Faker repeats itself at scale (common names), so number the duplicates.
      const original = value
      for (let n = 2; seen.has(value); n += 1) value = withSuffix(preset, original, n)
      seen.add(value)
    }
    values.push(value)
  }
  return { values }
}

/** A version 4 UUID built from the seeded stream, so it is reproducible. */
function uuid(random: Random): string {
  const hex = Array.from({ length: 4 }, () => random.uint32().toString(16).padStart(8, '0')).join(
    '',
  )
  const variant = '89ab'[random.int(0, 3)] ?? '8'
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

/** List values are typed by the user as text; numeric columns get numbers. */
function toTypedValue(text: string, affinity: TypeAffinity): Value {
  if (isNumericAffinity(affinity)) {
    const value = Number(text)
    if (Number.isFinite(value)) return value
  }
  if (affinity === 'boolean') {
    if (/^(true|t|yes|1)$/i.test(text)) return true
    if (/^(false|f|no|0)$/i.test(text)) return false
  }
  return text
}

/** Days since 1970-01-01 (UTC), or null when the text is not a real `YYYY-MM-DD` date. */
export function parseIsoDay(text: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null
  const ms = Date.parse(`${text}T00:00:00Z`)
  if (Number.isNaN(ms) || formatDate(ms) !== text) return null
  return Math.floor(ms / DAY_MS)
}

function formatDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

function formatTimestamp(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19).replace('T', ' ')
}
