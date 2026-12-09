import type { Column, Table } from '../schema/types'
import { typeAffinity } from './columnTypes'
import { ownEntry } from './ownEntry'
import {
  DEFAULT_ROW_COUNT,
  MAX_ROWS,
  MIN_ROWS,
  type FakePreset,
  type GeneratorSpec,
  type Skew,
} from './types'

/** A fixed range, not "the last few years", so the same seed gives the same dates next year too. */
export const DEFAULT_DATE_RANGE = { from: '2022-01-01', to: '2025-12-31' } as const

const PERSON_TABLE =
  /user|customer|person|people|employee|author|student|member|client|staff|contact/
const PRODUCT_TABLE = /product|item|book|article/
const COMPANY_TABLE = /compan|organi[sz]ation|vendor|supplier/

const fake = (preset: FakePreset): GeneratorSpec => ({ kind: 'fake', preset })
const number = (min: number, max: number, decimals = 0, skew: Skew = 'even'): GeneratorSpec => ({
  kind: 'number',
  min,
  max,
  decimals,
  skew,
})
const pick = (values: string[]): GeneratorSpec => ({ kind: 'pick', values, skew: 'even' })

/**
 * A sensible generator guessed from the column's name and type, so a pasted schema gives
 * believable data before the user touches anything.
 */
export function defaultGenerator(table: Table, column: Column): GeneratorSpec {
  if (column.references) return { kind: 'foreignKey', skew: 'even' }

  const name = column.name.toLowerCase()
  const tableName = table.name.toLowerCase()
  const affinity = typeAffinity(column.dataType)

  if (affinity === 'uuid') return { kind: 'uuid' }
  if (column.primaryKey && affinity === 'integer') return { kind: 'sequence', start: 1 }
  if (affinity === 'boolean' || /^(is|has)_/.test(name)) return { kind: 'boolean' }
  if (affinity === 'date' || affinity === 'timestamp' || /(_at|_on|_date)$|^date/.test(name)) {
    return { kind: 'date', ...DEFAULT_DATE_RANGE }
  }

  const fromName = guessFromName(name, tableName)
  if (fromName) return fromName

  if (affinity === 'integer') return number(1, 1000)
  if (affinity === 'decimal') return number(1, 1000, 2)
  return fake('words')
}

function guessFromName(name: string, tableName: string): GeneratorSpec | null {
  if (name.includes('email')) return fake('email')
  if (/^(first_?name|given_name|forename)$/.test(name)) return fake('firstName')
  if (/^(last_?name|surname|family_name)$/.test(name)) return fake('lastName')
  if (
    /full_?name|display_?name|^(customer|author|user|employee|person|contact)_?name$/.test(name)
  ) {
    return fake('fullName')
  }
  if (/user_?name|^login$|^handle$/.test(name)) return fake('username')
  if (/phone|mobile/.test(name)) return fake('phone')
  if (name.includes('city')) return fake('city')
  if (name.includes('country')) return fake('country')
  if (/company|employer/.test(name)) return fake('company')
  if (/url|website|link/.test(name)) return fake('url')
  if (name === 'name') {
    if (PERSON_TABLE.test(tableName)) return fake('fullName')
    if (PRODUCT_TABLE.test(tableName)) return fake('productName')
    if (COMPANY_TABLE.test(tableName)) return fake('company')
    return fake('words')
  }
  if (name.includes('status')) {
    return /order|shipment|deliver/.test(tableName)
      ? pick(['pending', 'paid', 'shipped', 'delivered', 'cancelled'])
      : pick(['active', 'pending', 'inactive'])
  }
  if (/rating|stars|score/.test(name)) return number(1, 5)
  if (/quantity|qty/.test(name)) return number(1, 10, 0, 'realistic')
  if (name === 'age') return number(18, 90)
  if (/price|amount|total|cost|fee|balance/.test(name)) return number(1, 500, 2, 'realistic')
  if (/salary|income/.test(name)) return number(30_000, 150_000, 0)
  if (/description|body|comment|content|notes?$|bio|summary|message|review/.test(name)) {
    return fake('sentence')
  }
  if (/title|label|tag/.test(name)) return fake('words')
  return null
}

/** The generator a column really uses: foreign keys always reference their parent. */
export function resolveGenerator(
  table: Table,
  column: Column,
  override: GeneratorSpec | undefined,
): GeneratorSpec {
  if (column.references) {
    return override?.kind === 'foreignKey' ? override : { kind: 'foreignKey', skew: 'even' }
  }
  if (override && override.kind !== 'foreignKey') return override
  return defaultGenerator(table, column)
}

export function clampRowCount(count: number): number {
  if (!Number.isFinite(count)) return DEFAULT_ROW_COUNT
  return Math.min(MAX_ROWS, Math.max(MIN_ROWS, Math.round(count)))
}

export function resolveRowCount(rowCounts: Record<string, number>, tableId: string): number {
  return clampRowCount(ownEntry(rowCounts, tableId) ?? DEFAULT_ROW_COUNT)
}
