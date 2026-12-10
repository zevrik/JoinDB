import { describe, expect, it } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import { generateSchemaSql } from '../../engine/schema/generateSchemaSql'
import { sequentialIds } from '../../test/ids'
import { createSchemaStore } from './schemaStore'

function storeWithExample() {
  const store = createSchemaStore(sequentialIds())
  store.getState().loadSql(EXAMPLE_SCHEMA_SQL)
  return store
}

function findColumn(store: ReturnType<typeof createSchemaStore>, table: string, column: string) {
  const t = store.getState().schema.tables.find((x) => x.name === table)
  const c = t?.columns.find((x) => x.name === column)
  if (!t || !c) throw new Error(`No column ${table}.${column}`)
  return { tableId: t.id, columnId: c.id }
}

describe('schema store', () => {
  it('pasting SQL creates the tables and places each card in its own spot', () => {
    const store = storeWithExample()
    const { schema, positions, parseError } = store.getState()
    expect(parseError).toBeNull()
    expect(schema.tables).toHaveLength(5)
    const spots = schema.tables.map((t) => JSON.stringify(positions[t.id]))
    expect(new Set(spots).size).toBe(5)
  })

  it('changing a column regenerates its CREATE TABLE and flashes the changed line', () => {
    const store = storeWithExample()
    const { tableId, columnId } = findColumn(store, 'customers', 'full_name')

    store.getState().updateColumn(tableId, columnId, { dataType: 'TEXT', notNull: false })

    const { sql, flash } = store.getState()
    expect(sql).toContain('CREATE TABLE customers (\n  id INTEGER PRIMARY KEY,')
    expect(sql).toContain('  full_name TEXT,\n')
    const lines = sql.split('\n')
    expect(flash?.lines.map((n) => lines[n - 1])).toContain('  full_name TEXT,')
  })

  it('each card edit restarts the flash', () => {
    const store = storeWithExample()
    const { tableId, columnId } = findColumn(store, 'products', 'name')
    store.getState().updateColumn(tableId, columnId, { name: 'title' })
    const first = store.getState().flash?.key ?? 0
    store.getState().updateColumn(tableId, columnId, { name: 'label' })
    expect(store.getState().flash?.key).toBe(first + 1)
  })

  it('editing the SQL updates the cards and keeps ids and positions', () => {
    const store = storeWithExample()
    const before = store.getState()
    const customers = before.schema.tables[0]
    if (!customers) throw new Error('missing table')

    store.getState().editSql(before.sql.replace('full_name VARCHAR(120)', 'display_name TEXT'))
    store.getState().applySql()

    const after = store.getState()
    expect(after.schema.tables[0]?.id).toBe(customers.id)
    expect(after.schema.tables[0]?.columns[2]).toMatchObject({
      id: customers.columns[2]?.id,
      name: 'display_name',
      dataType: 'TEXT',
    })
    expect(after.positions[customers.id]).toEqual(before.positions[customers.id])
  })

  it('a parse error keeps the last valid schema and the text as typed', () => {
    const store = storeWithExample()
    const { schema } = store.getState()

    store.getState().editSql('CREATE TABLE broken (')
    store.getState().applySql()

    const state = store.getState()
    expect(state.parseError?.message).toBeTruthy()
    expect(state.schema).toBe(schema)
    expect(state.sql).toBe('CREATE TABLE broken (')
  })

  it('a card edit after a parse error clears it', () => {
    const store = storeWithExample()
    store.getState().editSql('CREATE TABLE broken (')
    store.getState().applySql()
    store.getState().addTable()
    expect(store.getState().parseError).toBeNull()
    expect(store.getState().sql).toContain('CREATE TABLE new_table (')
  })

  it('adding a table and a column, then removing them, keeps everything in sync', () => {
    const store = createSchemaStore(sequentialIds())
    const tableId = store.getState().addTable()
    const columnId = store.getState().addColumn(tableId)
    expect(store.getState().sql).toBe(
      'CREATE TABLE new_table (\n  id INTEGER PRIMARY KEY,\n  new_column TEXT\n);',
    )

    if (!columnId) throw new Error('column not added')
    store.getState().removeColumn(tableId, columnId)
    store.getState().removeTable(tableId)
    expect(store.getState().sql).toBe('')
    expect(store.getState().positions).toEqual({})
  })

  it('remembers where a card was dragged', () => {
    const store = createSchemaStore(sequentialIds())
    const tableId = store.getState().addTable()
    store.getState().moveTable(tableId, { x: 500, y: 120 })
    expect(store.getState().positions[tableId]).toEqual({ x: 500, y: 120 })
  })

  it('swaps in a saved schema with its card positions and regenerated SQL', () => {
    const saved = storeWithExample().getState()
    const [first, second] = saved.schema.tables
    if (!first || !second) throw new Error('example schema changed')
    const store = createSchemaStore(sequentialIds('other'))
    store.getState().editSql('CREATE TABLE half_typed (')
    store.getState().applySql()
    expect(store.getState().parseError).not.toBeNull()

    store.getState().replaceSchema(saved.schema, { [first.id]: { x: 900, y: 10 } })
    const state = store.getState()
    expect(state.schema).toBe(saved.schema)
    expect(state.sql).toBe(generateSchemaSql(saved.schema))
    expect(state.parseError).toBeNull()
    expect(state.positions[first.id]).toEqual({ x: 900, y: 10 })
    // A table without a saved position still gets a spot of its own.
    expect(state.positions[second.id]).toBeDefined()
  })
})
