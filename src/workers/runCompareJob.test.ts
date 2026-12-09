import { describe, expect, it } from 'vitest'
import { growthExponent } from '../engine/query/costProjection'
import { EXAMPLE_SCHEMA_SQL } from '../engine/schema/exampleSchema'
import { parseSchemaSql } from '../engine/schema/parseSchemaSql'
import { sequentialIds } from '../test/ids'
import { runCompareJob, runScaleJob } from './runCompareJob'

const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
if (!parsed.ok) throw new Error(parsed.error.message)
const schema = parsed.schema
const byName = (name: string) => schema.tables.find((table) => table.name === name)?.id ?? ''
const config = {
  seed: 5,
  rowCounts: {
    [byName('customers')]: 20,
    [byName('products')]: 20,
    [byName('orders')]: 50,
    [byName('order_items')]: 100,
    [byName('reviews')]: 40,
  },
  generators: {},
}

/** The same question three ways. */
const JOIN = `SELECT c.full_name, oi.quantity FROM customers c
  JOIN orders o ON o.customer_id = c.id JOIN order_items oi ON oi.order_id = o.id`
const COMMA_JOIN = `SELECT c.full_name, oi.quantity FROM customers c, orders o, order_items oi
  WHERE o.customer_id = c.id AND oi.order_id = o.id`
const REVERSED = `SELECT c.full_name, oi.quantity FROM order_items oi
  JOIN orders o ON o.id = oi.order_id JOIN customers c ON c.id = o.customer_id`

describe('runCompareJob', () => {
  it('runs every query on the same data and tells whether they agree', () => {
    const response = runCompareJob({
      id: 1,
      kind: 'compare',
      schema,
      config,
      indexes: [],
      queries: [JOIN, COMMA_JOIN, REVERSED, 'SELECT nope FROM orders'],
    })
    if (!response.ok) throw new Error(response.message)
    const [join, comma, reversed, broken] = response.result.outcomes
    if (!join?.ok || !comma?.ok || !reversed?.ok) throw new Error('a query failed')

    expect(comma.fingerprint).toBe(join.fingerprint)
    expect(reversed.fingerprint).toBe(join.fingerprint)
    // The comma join tests every combination of the three tables before WHERE.
    expect(comma.cost.rowsExamined).toBeGreaterThan(join.cost.rowsExamined * 5)
    expect(broken).toMatchObject({
      ok: false,
      message: 'Column "nope" does not exist in orders.',
      tooBig: false,
    })
    expect(response.result.largestTable).toBe(100)
  })

  it('stops a query that is too big for the data, and says so', () => {
    const response = runCompareJob({
      id: 3,
      kind: 'compare',
      schema,
      config,
      indexes: [],
      queries: [JOIN, COMMA_JOIN],
      maxWork: 50_000,
    })
    if (!response.ok) throw new Error(response.message)
    const [join, comma] = response.result.outcomes
    expect(join?.ok).toBe(true)
    // 20 × 50 × 100 = 100,000 combinations, twice what this run may do.
    expect(comma).toMatchObject({ ok: false, tooBig: true })
  })
})

describe('runScaleJob', () => {
  it('measures each query as the data grows, and stops the expensive one first', () => {
    const response = runScaleJob({
      id: 2,
      kind: 'scale',
      schema,
      config,
      indexes: [],
      queries: [JOIN, COMMA_JOIN],
      sizes: [50, 100, 200, 400],
      stopWork: 400_000,
    })
    if (!response.ok) throw new Error(response.message)
    const [join, comma] = response.result.series
    if (!join || !comma) throw new Error('missing series')

    expect(join.points.map((point) => point.rows)).toEqual([50, 100, 200, 400])
    expect(join.stopped).toBeNull()
    expect(comma.points.length).toBeLessThan(4)
    expect(comma.stopped).toMatch(/^Measured up to [\d,]+ rows; past that, projected\.$/)
    // Two nested loops grow about n²; the cross product of three tables about n³.
    expect(growthExponent(join.points, 'rowsExamined')).toBeGreaterThan(1.6)
    expect(growthExponent(join.points, 'rowsExamined')).toBeLessThan(2.4)
    expect(growthExponent(comma.points, 'rowsExamined')).toBeGreaterThan(2.5)
  })
})
