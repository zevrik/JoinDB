import { describe, expect, it } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../engine/schema/exampleSchema'
import { parseSchemaSql } from '../engine/schema/parseSchemaSql'
import { sequentialIds } from '../test/ids'
import { runNormalizeJob } from './runNormalizeJob'

describe('runNormalizeJob', () => {
  const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
  if (!parsed.ok) throw new Error(parsed.error.message)
  const { schema } = parsed
  const orders = schema.tables.find((table) => table.name === 'orders')
  if (!orders) throw new Error('No orders table')
  const config = { seed: 9, rowCounts: { [orders.id]: 40 }, generators: {} }

  it("checks dependencies against the table's full generated rows", () => {
    const response = runNormalizeJob({
      id: 4,
      schema,
      config,
      tableId: orders.id,
      fds: [
        { lhs: ['id'], rhs: ['customer_id', 'status', 'placed_at'] },
        { lhs: ['status'], rhs: ['customer_id'] },
      ],
      splits: [[['id', 'customer_id', 'status', 'placed_at']]],
    })
    if (!response.ok) throw new Error(response.message)
    expect(response.id).toBe(4)
    expect(response.result.rowCount).toBe(40)
    expect(response.result.checks.map((check) => check.holds)).toEqual([true, false])
    expect(response.result.joinBacks).toMatchObject([{ lossless: true }])
  })

  it('reports a table that is no longer in the schema', () => {
    const response = runNormalizeJob({
      id: 1,
      schema,
      config,
      tableId: 'gone',
      fds: [],
      splits: [],
    })
    expect(response).toMatchObject({ ok: false, message: /no longer in the schema/ })
  })
})
