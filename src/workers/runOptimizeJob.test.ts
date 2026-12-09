import { describe, expect, it } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../engine/schema/exampleSchema'
import { parseSchemaSql } from '../engine/schema/parseSchemaSql'
import { sequentialIds } from '../test/ids'
import type { Measured } from './optimizeProtocol'
import { runOptimizeJob } from './runOptimizeJob'

const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
if (!parsed.ok) throw new Error(parsed.error.message)
const schema = parsed.schema
const rows = (count: number) => ({
  seed: 2,
  rowCounts: Object.fromEntries(schema.tables.map((table) => [table.id, count])),
  generators: {},
})

const SLOW = `SELECT c.full_name, oi.quantity
FROM customers c, orders o, order_items oi
WHERE o.customer_id = c.id AND oi.order_id = o.id`

const work = (measured: Measured | null) =>
  measured ? measured.cost.rowsExamined + measured.cost.comparisons : Number.POSITIVE_INFINITY

describe('runOptimizeJob', () => {
  it('verifies a faster rewrite by running both versions on the data', () => {
    const response = runOptimizeJob({ id: 1, schema, config: rows(30), indexes: [], sql: SLOW })
    if (!response.ok) throw new Error(response.message)
    const [move] = response.result.suggestions
    expect(move).toMatchObject({ rule: 'move-filter', verdict: 'same', checkedOn: null })
    expect(work(move?.rewrite ?? null) * 10).toBeLessThan(work(move?.original ?? null))
    expect(move?.rewrite?.rowCount).toBe(move?.original?.rowCount)
  })

  it('checks the rows on a smaller copy when the original is too big for the data', () => {
    const response = runOptimizeJob({
      id: 2,
      schema,
      config: rows(120),
      indexes: [],
      sql: SLOW,
      maxWork: 300_000,
    })
    if (!response.ok) throw new Error(response.message)
    const [move] = response.result.suggestions
    // 120³ combinations: far past the limit. The rewrite finishes on the full data.
    expect(move?.original).toBeNull()
    expect(move?.rewrite).not.toBeNull()
    expect(move?.verdict).toBe('same')
    expect(move?.checkedOn).toBeLessThan(120)
    expect(response.result.maxWork).toBe(300_000)
  })

  it('returns no suggestions for a query no rule applies to', () => {
    const response = runOptimizeJob({
      id: 3,
      schema,
      config: rows(20),
      indexes: [],
      sql: 'SELECT id FROM orders WHERE id < 5',
    })
    expect(response).toMatchObject({ ok: true, result: { suggestions: [] } })
  })

  it('reports bad SQL with its message', () => {
    const response = runOptimizeJob({
      id: 4,
      schema,
      config: rows(20),
      indexes: [],
      sql: 'SELECT nope FROM orders',
    })
    expect(response).toMatchObject({
      ok: false,
      message: 'Column "nope" does not exist in orders.',
    })
  })
})
