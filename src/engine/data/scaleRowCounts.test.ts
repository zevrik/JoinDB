import { describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { EXAMPLE_SCHEMA_SQL } from '../schema/exampleSchema'
import { parseSchemaSql } from '../schema/parseSchemaSql'
import { largestTableRows, scaleRowCounts } from './scaleRowCounts'

const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
if (!parsed.ok) throw new Error(parsed.error.message)
const schema = parsed.schema
const byName = (name: string) => schema.tables.find((table) => table.name === name)?.id ?? ''

describe('scaleRowCounts', () => {
  const rowCounts = {
    [byName('customers')]: 60,
    [byName('products')]: 40,
    [byName('orders')]: 150,
    [byName('order_items')]: 300,
    [byName('reviews')]: 120,
  }

  it('grows the biggest table to the target and keeps the others in proportion', () => {
    const scaled = scaleRowCounts(schema, rowCounts, 3000)
    expect(scaled[byName('order_items')]).toBe(3000)
    expect(scaled[byName('orders')]).toBe(1500)
    expect(scaled[byName('customers')]).toBe(600)
    expect(largestTableRows(schema, scaled)).toBe(3000)
  })

  it('stays inside the generator limits', () => {
    const scaled = scaleRowCounts(schema, rowCounts, 20)
    expect(scaled[byName('products')]).toBe(10)
    expect(scaleRowCounts(schema, rowCounts, 5_000_000)[byName('order_items')]).toBe(1_000_000)
  })
})
