import { describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { generateDataset } from '../data/generateDataset'
import { EXAMPLE_SCHEMA_SQL } from '../schema/exampleSchema'
import { parseSchemaSql } from '../schema/parseSchemaSql'
import { TX_ROW_LIMIT, toTxTables } from './fromDataset'

describe('toTxTables', () => {
  const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
  if (!parsed.ok) throw new Error(parsed.error.message)
  const { schema } = parsed
  const customers = schema.tables.find((table) => table.name === 'customers')
  const rowCounts = Object.fromEntries(schema.tables.map((table) => [table.id, 50]))
  const config = { seed: 3, rowCounts, generators: {} }

  it('keeps the first 20 rows of each table, columns in schema order', () => {
    const { dataset } = generateDataset(schema, config)
    const tables = toTxTables(schema, dataset)
    expect(tables.map((table) => table.rows.length)).toEqual(schema.tables.map(() => TX_ROW_LIMIT))
    const first = tables.find((table) => table.name === 'customers')
    expect(first?.columns).toEqual(customers?.columns.map((column) => column.name))
    expect(first?.rows[0]?.[0]).toBe(
      dataset.tables.find((t) => t.name === 'customers')?.columns[
        customers?.columns[0]?.id ?? ''
      ]?.[0],
    )
  })

  it('gives the same rows for the same seed', () => {
    const once = toTxTables(schema, generateDataset(schema, config).dataset)
    const again = toTxTables(schema, generateDataset(schema, config).dataset)
    expect(again).toEqual(once)
  })
})
