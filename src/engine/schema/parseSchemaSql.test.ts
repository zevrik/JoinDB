import { describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { EXAMPLE_SCHEMA_SQL } from './exampleSchema'
import { parseSchemaSql } from './parseSchemaSql'
import type { Schema } from './types'

function parseOk(sql: string): { schema: Schema; warnings: string[] } {
  const result = parseSchemaSql(sql, sequentialIds())
  if (!result.ok) throw new Error(`Expected SQL to parse: ${result.error.message}`)
  return result
}

function column(schema: Schema, table: string, name: string) {
  const found = schema.tables.find((t) => t.name === table)?.columns.find((c) => c.name === name)
  if (!found) throw new Error(`No column ${table}.${name}`)
  return found
}

describe('parseSchemaSql', () => {
  it('reads every table and column of the example schema', () => {
    const { schema, warnings } = parseOk(EXAMPLE_SCHEMA_SQL)
    expect(warnings).toEqual([])
    expect(schema.tables.map((t) => t.name)).toEqual([
      'customers',
      'products',
      'orders',
      'order_items',
      'reviews',
    ])
    expect(schema.tables.map((t) => t.columns.length)).toEqual([4, 4, 4, 3, 5])
  })

  it('reads column types, flags and defaults', () => {
    const { schema } = parseOk(EXAMPLE_SCHEMA_SQL)
    expect(column(schema, 'customers', 'email')).toEqual({
      id: expect.any(String),
      name: 'email',
      dataType: 'VARCHAR(255)',
      primaryKey: false,
      unique: true,
      notNull: true,
      defaultValue: null,
      references: null,
    })
    expect(column(schema, 'products', 'price').dataType).toBe('DECIMAL(10, 2)')
    expect(column(schema, 'products', 'in_stock').defaultValue).toBe('TRUE')
    expect(column(schema, 'orders', 'status').defaultValue).toBe("'pending'")
    expect(column(schema, 'orders', 'placed_at').defaultValue).toBe('CURRENT_TIMESTAMP')
  })

  it('reads inline and table-level foreign keys', () => {
    const { schema } = parseOk(EXAMPLE_SCHEMA_SQL)
    expect(column(schema, 'orders', 'customer_id').references).toEqual({
      table: 'customers',
      column: 'id',
    })
    expect(column(schema, 'order_items', 'product_id').references).toEqual({
      table: 'products',
      column: 'id',
    })
  })

  it('marks every column of a composite primary key', () => {
    const { schema } = parseOk(EXAMPLE_SCHEMA_SQL)
    expect(column(schema, 'order_items', 'order_id').primaryKey).toBe(true)
    expect(column(schema, 'order_items', 'product_id').primaryKey).toBe(true)
    expect(column(schema, 'order_items', 'quantity').primaryKey).toBe(false)
  })

  it('keeps quoted identifiers exactly as written', () => {
    const { schema } = parseOk('CREATE TABLE "Order Items" ("Line No" INTEGER);')
    expect(schema.tables[0]?.name).toBe('Order Items')
    expect(schema.tables[0]?.columns[0]?.name).toBe('Line No')
  })

  it('keeps type suffixes, arrays and negative or expression defaults', () => {
    const { schema } = parseOk(
      'CREATE TABLE t (a TIMESTAMP WITH TIME ZONE, b VARCHAR(20)[], c INTEGER DEFAULT -1, d BIGINT DEFAULT (1 + 2));',
    )
    expect(column(schema, 't', 'a').dataType).toBe('TIMESTAMP WITH TIME ZONE')
    expect(column(schema, 't', 'b').dataType).toBe('VARCHAR(20)[]')
    expect(column(schema, 't', 'c').defaultValue).toBe('-1')
    expect(column(schema, 't', 'd').defaultValue).toBe('(1 + 2)')
  })

  it('skips other statements and unsupported constraints with a warning', () => {
    const { schema, warnings } = parseOk(
      'CREATE TABLE t (a INT, b INT, UNIQUE (a, b));\nINSERT INTO t VALUES (1, 2);',
    )
    expect(schema.tables).toHaveLength(1)
    expect(warnings).toEqual([
      'Skipped an unsupported UNIQUE constraint on t.',
      'Skipped a INSERT statement.',
    ])
  })

  it('returns an empty schema for empty input', () => {
    expect(parseOk('').schema).toEqual({ tables: [] })
    expect(parseOk('-- nothing yet\n').schema).toEqual({ tables: [] })
  })

  it('reports the line of a syntax error', () => {
    const result = parseSchemaSql(
      'CREATE TABLE t (\n  id INTEGER,\n  name VARCHR(\n);',
      sequentialIds(),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.line).toBe(3)
      expect(result.error.message).toMatch(/^Unexpected/)
    }
  })

  it('gives every table and column its own id', () => {
    const { schema } = parseOk(EXAMPLE_SCHEMA_SQL)
    const ids = schema.tables.flatMap((t) => [t.id, ...t.columns.map((c) => c.id)])
    expect(new Set(ids).size).toBe(ids.length)
  })
})
