import { describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { EXAMPLE_SCHEMA_SQL } from '../schema/exampleSchema'
import { parseSchemaSql } from '../schema/parseSchemaSql'
import type { Column, Table } from '../schema/types'
import { typeAffinity } from './columnTypes'
import { clampRowCount, defaultGenerator, resolveGenerator } from './defaults'

function col(fields: Partial<Column> & { name: string }): Column {
  return {
    id: fields.name,
    dataType: 'TEXT',
    primaryKey: false,
    unique: false,
    notNull: false,
    defaultValue: null,
    references: null,
    ...fields,
  }
}

const table = (name: string): Table => ({ id: name, name, columns: [] })

describe('defaultGenerator', () => {
  it('guesses believable generators for the example schema', () => {
    const result = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
    if (!result.ok) throw new Error(result.error.message)
    const guesses = Object.fromEntries(
      result.schema.tables.flatMap((t) =>
        t.columns.map((c) => {
          const spec = defaultGenerator(t, c)
          return [`${t.name}.${c.name}`, spec.kind === 'fake' ? spec.preset : spec.kind]
        }),
      ),
    )
    expect(guesses).toEqual({
      'customers.id': 'sequence',
      'customers.email': 'email',
      'customers.full_name': 'fullName',
      'customers.created_at': 'date',
      'products.id': 'sequence',
      'products.name': 'productName',
      'products.price': 'number',
      'products.in_stock': 'boolean',
      'orders.id': 'sequence',
      'orders.customer_id': 'foreignKey',
      'orders.status': 'pick',
      'orders.placed_at': 'date',
      'order_items.order_id': 'foreignKey',
      'order_items.product_id': 'foreignKey',
      'order_items.quantity': 'number',
      'reviews.id': 'sequence',
      'reviews.product_id': 'foreignKey',
      'reviews.customer_id': 'foreignKey',
      'reviews.rating': 'number',
      'reviews.body': 'sentence',
    })
  })

  it('uses the table to decide what a plain "name" column holds', () => {
    const name = col({ name: 'name' })
    expect(defaultGenerator(table('users'), name)).toEqual({ kind: 'fake', preset: 'fullName' })
    expect(defaultGenerator(table('suppliers'), name)).toEqual({ kind: 'fake', preset: 'company' })
    expect(defaultGenerator(table('tags'), name)).toEqual({ kind: 'fake', preset: 'words' })
  })

  it('falls back on the column type', () => {
    expect(defaultGenerator(table('t'), col({ name: 'x', dataType: 'UUID' }))).toEqual({
      kind: 'uuid',
    })
    expect(defaultGenerator(table('t'), col({ name: 'x', dataType: 'BIGINT' }))).toMatchObject({
      kind: 'number',
      decimals: 0,
    })
    expect(
      defaultGenerator(table('t'), col({ name: 'x', dataType: 'NUMERIC(8, 2)' })),
    ).toMatchObject({ kind: 'number', decimals: 2 })
  })
})

describe('resolveGenerator', () => {
  const fk = col({ name: 'user_id', references: { table: 'users', column: 'id' } })

  it('always uses a foreign key generator for foreign key columns', () => {
    expect(resolveGenerator(table('t'), fk, { kind: 'boolean' })).toEqual({
      kind: 'foreignKey',
      skew: 'even',
    })
    expect(resolveGenerator(table('t'), fk, { kind: 'foreignKey', skew: 'realistic' })).toEqual({
      kind: 'foreignKey',
      skew: 'realistic',
    })
  })

  it('ignores a stale foreign key override once the column is no longer a foreign key', () => {
    const plain = col({ name: 'email' })
    expect(resolveGenerator(table('t'), plain, { kind: 'foreignKey', skew: 'even' })).toEqual({
      kind: 'fake',
      preset: 'email',
    })
  })
})

describe('typeAffinity and clampRowCount', () => {
  it('maps SQL types to affinities', () => {
    expect(typeAffinity('SMALLINT')).toBe('integer')
    expect(typeAffinity('INT4')).toBe('integer')
    expect(typeAffinity('INTERVAL')).toBe('text')
    expect(typeAffinity('TIMESTAMP WITH TIME ZONE')).toBe('timestamp')
    expect(typeAffinity('DATE')).toBe('date')
    expect(typeAffinity('DOUBLE PRECISION')).toBe('decimal')
    expect(typeAffinity('VARCHAR(20)')).toBe('text')
  })

  it('keeps row counts between 10 and 1,000,000', () => {
    expect(clampRowCount(3)).toBe(10)
    expect(clampRowCount(5_000_000)).toBe(1_000_000)
    expect(clampRowCount(Number.NaN)).toBe(1000)
    expect(clampRowCount(1234.6)).toBe(1235)
  })
})
