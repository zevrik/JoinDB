import { describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import {
  addColumn,
  addTable,
  removeColumn,
  removeTable,
  renameTable,
  uniqueName,
  updateColumn,
} from './operations'
import { parseSchemaSql } from './parseSchemaSql'
import type { Schema } from './types'

function parse(sql: string): Schema {
  const result = parseSchemaSql(sql, sequentialIds('p'))
  if (!result.ok) throw new Error(result.error.message)
  return result.schema
}

const SHOP = parse(`
  CREATE TABLE customers (id INTEGER PRIMARY KEY, email TEXT);
  CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_id INTEGER REFERENCES customers (id));
`)

function tableId(schema: Schema, name: string): string {
  const id = schema.tables.find((t) => t.name === name)?.id
  if (!id) throw new Error(`No table ${name}`)
  return id
}

function columnId(schema: Schema, tableName: string, name: string): string {
  const id = schema.tables
    .find((t) => t.name === tableName)
    ?.columns.find((c) => c.name === name)?.id
  if (!id) throw new Error(`No column ${tableName}.${name}`)
  return id
}

const fk = (schema: Schema) =>
  schema.tables.find((t) => t.name === 'orders')?.columns.find((c) => c.name === 'customer_id')
    ?.references

describe('schema operations', () => {
  it('adds a table with a unique name and an id primary key', () => {
    const first = addTable({ tables: [] }, sequentialIds())
    const second = addTable(first.schema, sequentialIds('x'))
    expect(first.table.name).toBe('new_table')
    expect(second.table.name).toBe('new_table_2')
    expect(first.table.columns).toMatchObject([
      { name: 'id', dataType: 'INTEGER', primaryKey: true },
    ])
  })

  it('renaming a table updates foreign keys that point at it', () => {
    const renamed = renameTable(SHOP, tableId(SHOP, 'customers'), 'clients')
    expect(renamed.tables[0]?.name).toBe('clients')
    expect(fk(renamed)).toEqual({ table: 'clients', column: 'id' })
  })

  it('removing a table clears foreign keys that pointed at it', () => {
    const removed = removeTable(SHOP, tableId(SHOP, 'customers'))
    expect(removed.tables.map((t) => t.name)).toEqual(['orders'])
    expect(fk(removed)).toBeNull()
  })

  it('adds a column with a unique name', () => {
    const { schema, column } = addColumn(SHOP, tableId(SHOP, 'customers'), sequentialIds('c'))
    expect(column?.name).toBe('new_column')
    expect(schema.tables[0]?.columns.map((c) => c.name)).toEqual(['id', 'email', 'new_column'])
  })

  it('updates a column without touching the others', () => {
    const id = tableId(SHOP, 'customers')
    const updated = updateColumn(SHOP, id, columnId(SHOP, 'customers', 'email'), {
      dataType: 'VARCHAR(255)',
      notNull: true,
    })
    expect(updated.tables[0]?.columns[1]).toMatchObject({ dataType: 'VARCHAR(255)', notNull: true })
    expect(updated.tables[1]).toBe(SHOP.tables[1])
  })

  it('renaming a referenced column updates foreign keys that point at it', () => {
    const updated = updateColumn(
      SHOP,
      tableId(SHOP, 'customers'),
      columnId(SHOP, 'customers', 'id'),
      { name: 'customer_no' },
    )
    expect(fk(updated)).toEqual({ table: 'customers', column: 'customer_no' })
  })

  it('removing a referenced column clears foreign keys that pointed at it', () => {
    const updated = removeColumn(
      SHOP,
      tableId(SHOP, 'customers'),
      columnId(SHOP, 'customers', 'id'),
    )
    expect(updated.tables[0]?.columns.map((c) => c.name)).toEqual(['email'])
    expect(fk(updated)).toBeNull()
  })

  it('ignores unknown ids', () => {
    expect(renameTable(SHOP, 'nope', 'x')).toBe(SHOP)
    expect(updateColumn(SHOP, 'nope', 'nope', { name: 'x' })).toBe(SHOP)
    expect(removeColumn(SHOP, tableId(SHOP, 'orders'), 'nope')).toBe(SHOP)
  })
})

describe('uniqueName', () => {
  it('appends the first free number, ignoring case', () => {
    expect(uniqueName('table', [])).toBe('table')
    expect(uniqueName('table', ['Table', 'table_2'])).toBe('table_3')
  })
})
