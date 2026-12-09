import { describe, expect, it } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../engine/schema/exampleSchema'
import { parseSchemaSql } from '../engine/schema/parseSchemaSql'
import { sequentialIds } from '../test/ids'
import { runQueryJob } from './runQueryJob'

const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
if (!parsed.ok) throw new Error(parsed.error.message)
const schema = parsed.schema
const rows20 = Object.fromEntries(schema.tables.map((table) => [table.id, 20]))
const config = { seed: 3, rowCounts: rows20, generators: {} }

describe('runQueryJob', () => {
  it('runs a join and sends back steps plus the base rows they touch', () => {
    const response = runQueryJob({
      id: 4,
      schema,
      config,
      sql: 'SELECT c.full_name, o.id FROM customers c JOIN orders o ON o.customer_id = c.id',
      indexes: [],
    })
    if (!response.ok) throw new Error(response.message)
    const { result } = response

    expect(response.id).toBe(4)
    expect(result.rowCount).toBe(20)
    expect(result.truncated).toBe(false)
    expect(result.sources.map((source) => [source.alias, source.rowCount])).toEqual([
      ['c', 20],
      ['o', 20],
    ])
    // Every row a step points at is in the snapshot, so the stage can draw it.
    const shown = result.sources.map((source) => new Set(source.rows.map(([rowId]) => rowId)))
    for (const step of result.steps) {
      if (step.type === 'scan')
        expect(shown[step.table === 'c' ? 0 : 1]?.has(step.rowId)).toBe(true)
    }
    expect(result.sources[0]?.rows[0]?.[1]).toHaveLength(4)
    expect(result.baseline).toBeNull()
    expect(result.nodeStats['join:1']).toEqual({ rowsIn: 400, rowsOut: 20 })
  })

  it('reads through an index, and compares with the same query without indexes', () => {
    const orders = schema.tables.find((table) => table.name === 'orders')
    const customerId = orders?.columns.find((column) => column.name === 'customer_id')
    const status = orders?.columns.find((column) => column.name === 'status')
    if (!orders || !customerId || !status) throw new Error('example schema changed')
    const response = runQueryJob({
      id: 2,
      schema,
      config,
      sql: 'SELECT c.full_name, o.id FROM customers c JOIN orders o ON o.customer_id = c.id',
      indexes: [
        { tableId: orders.id, columnId: customerId.id },
        { tableId: orders.id, columnId: status.id },
        { tableId: orders.id, columnId: 'gone' },
      ],
    })
    if (!response.ok) throw new Error(response.message)
    const { result } = response

    expect(result.plan.find((node) => node.id === 'scan:1')?.kind).toBe('lookup')
    expect(result.baseline).toMatchObject({ ok: true, cost: { rowsExamined: 420 } })
    expect(result.cost.rowsExamined).toBe(40)
    expect(result.rowCount).toBe(20)
    // An index on a column that no longer exists is left out.
    expect(result.indexes.map((index) => [index.name, index.used])).toEqual([
      ['idx_orders_customer_id', true],
      ['idx_orders_status', false],
    ])
    expect(result.indexes[0]?.cost).toMatchObject({ entries: 20, keyBytes: 4, pages: 1 })
  })

  it('returns SQL errors with their line', () => {
    const response = runQueryJob({
      id: 1,
      schema,
      config,
      sql: 'SELECT id\nFROM orders\nWHERE id = = 1',
      indexes: [],
    })
    expect(response).toMatchObject({ ok: false, line: 3 })
  })

  it('returns name errors from the binder', () => {
    const response = runQueryJob({
      id: 1,
      schema,
      config,
      sql: 'SELECT nope FROM orders',
      indexes: [],
    })
    expect(response).toMatchObject({
      ok: false,
      message: 'Column "nope" does not exist in orders.',
    })
  })
})
