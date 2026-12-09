import type { Database } from 'sql.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { loadIntoSqlite, normalizeRows, sortRows } from '../../test/sqlite'
import { generateDataset } from '../data/generateDataset'
import type { Dataset } from '../data/types'
import type { IndexDef } from '../index/types'
import { runQuery } from '../query/runQuery'
import { EXAMPLE_SCHEMA_SQL } from '../schema/exampleSchema'
import { parseSchemaSql } from '../schema/parseSchemaSql'
import type { Schema } from '../schema/types'
import { suggestRewrites } from './suggestRewrites'
import type { RuleId, Suggestion } from './types'

let schema: Schema
let dataset: Dataset
let db: Database

beforeAll(async () => {
  const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
  if (!parsed.ok) throw new Error(parsed.error.message)
  schema = parsed.schema
  const rowCounts = Object.fromEntries(schema.tables.map((table) => [table.id, 40]))
  dataset = generateDataset(schema, { seed: 3, rowCounts, generators: {} }).dataset
  db = await loadIntoSqlite(schema, dataset)
})

function indexOn(table: string, column: string): IndexDef {
  const found = schema.tables.find((candidate) => candidate.name === table)
  const columnId = found?.columns.find((candidate) => candidate.name === column)?.id
  if (!found || !columnId) throw new Error(`no ${table}.${column}`)
  return { tableId: found.id, columnId }
}

function only(sql: string, rule: RuleId, indexes: IndexDef[] = []): Suggestion {
  const found = suggestRewrites(sql, schema, indexes).filter((s) => s.rule === rule)
  expect(found).toHaveLength(1)
  const [suggestion] = found
  if (!suggestion) throw new Error('no suggestion')
  return suggestion
}

const pick = <T>(rows: readonly T[][], keep: number[] | null): (T | null)[][] =>
  keep ? rows.map((row) => keep.map((index) => row[index] ?? null)) : [...rows]

/** The rewrite returns what SQLite returns for the original, on the kept columns. */
function expectSameRows(original: string, suggestion: Suggestion, indexes: IndexDef[] = []) {
  const rewritten = runQuery(suggestion.sql, schema, dataset, {
    indexes,
    joinAlgorithm: suggestion.algorithm,
  })
  const sqlite = pick(db.exec(original)[0]?.values ?? [], suggestion.keep)
  expect(sortRows(normalizeRows(rewritten.rows))).toEqual(sortRows(normalizeRows(sqlite)))
  expect(rewritten.rows.length).toBeGreaterThan(0)
}

const work = (sql: string, options: Parameters<typeof runQuery>[3] = {}) => {
  const { cost } = runQuery(sql, schema, dataset, { ...options, maxRecordedSteps: 0 })
  return cost.rowsExamined + cost.comparisons
}

describe('move filters into the joins', () => {
  const COMMA_JOIN = `SELECT c.full_name, oi.quantity
FROM customers c, orders o, order_items oi
WHERE o.customer_id = c.id AND oi.order_id = o.id AND oi.quantity > 1`

  it('turns the cubic comma join into joins, verified and far faster', () => {
    const suggestion = only(COMMA_JOIN, 'move-filter')
    expect(suggestion.sql).toBe(`SELECT c.full_name, oi.quantity
FROM customers c
JOIN orders o ON o.customer_id = c.id
JOIN order_items oi ON oi.order_id = o.id AND oi.quantity > 1`)
    expectSameRows(COMMA_JOIN, suggestion)
    expect(work(suggestion.sql) * 10).toBeLessThan(work(COMMA_JOIN))
  })

  it('moves a filter on an early table into the next inner join, never into a LEFT JOIN', () => {
    const sql = `SELECT c.id, o.id, oi.product_id FROM customers c
JOIN orders o ON o.customer_id = c.id
LEFT JOIN order_items oi ON oi.order_id = o.id
JOIN products p ON p.id = oi.product_id
WHERE o.status = 'paid'`
    const suggestion = only(sql, 'move-filter')
    expect(suggestion.sql).toContain("JOIN orders o ON o.customer_id = c.id AND o.status = 'paid'")
    expect(suggestion.sql).not.toContain('WHERE')
    expectSameRows(sql, suggestion)
    expect(work(suggestion.sql)).toBeLessThan(work(sql))

    const leftOnly = `SELECT c.id, o.id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.status = 'paid'`
    expect(suggestRewrites(leftOnly, schema).some((s) => s.rule === 'move-filter')).toBe(false)
  })

  it('leaves a filter alone when it already runs at the last join', () => {
    const sql = `SELECT c.id FROM customers c JOIN orders o ON o.customer_id = c.id WHERE o.id < 5`
    expect(suggestRewrites(sql, schema)).toEqual([])
  })
})

describe('take the arithmetic off an indexed column', () => {
  it('moves + to the constant side so the index can seek', () => {
    // A customer who has orders, so the check is not on an empty result.
    const index = [indexOn('orders', 'customer_id')]
    const orders = dataset.tables.find((table) => table.tableId === index[0]?.tableId)
    const customer = Number(orders?.columns[index[0]?.columnId ?? '']?.[0])
    const sql = `SELECT id, status FROM orders WHERE customer_id + 1 = ${customer + 1} AND id > 0`
    const suggestion = only(sql, 'unwrap-indexed-column', index)
    expect(suggestion.sql).toBe(
      `SELECT id, status\nFROM orders\nWHERE customer_id = ${customer} AND id > 0`,
    )
    expect(suggestion.reason).toContain('idx_orders_customer_id')
    expectSameRows(sql, suggestion, index)
    expect(work(suggestion.sql, { indexes: index }) * 3).toBeLessThan(work(sql, { indexes: index }))
  })

  it('flips the comparison for a constant minus the column and for a negative factor', () => {
    const index = [indexOn('orders', 'customer_id')]
    const minus = only(
      'SELECT id FROM orders WHERE 20 - customer_id > 15',
      'unwrap-indexed-column',
      index,
    )
    expect(minus.sql).toContain('WHERE customer_id < 5')
    expectSameRows('SELECT id FROM orders WHERE 20 - customer_id > 15', minus, index)
    const times = only(
      'SELECT id FROM orders WHERE customer_id * -2 >= -10',
      'unwrap-indexed-column',
      index,
    )
    expect(times.sql).toContain('WHERE customer_id <= 5')
    expectSameRows('SELECT id FROM orders WHERE customer_id * -2 >= -10', times, index)
  })

  it('drops COALESCE when its fallback fails the test anyway', () => {
    const sql = 'SELECT id FROM orders WHERE COALESCE(customer_id, 0) = 4'
    const index = [indexOn('orders', 'customer_id')]
    const suggestion = only(sql, 'unwrap-indexed-column', index)
    expect(suggestion.sql).toContain('WHERE customer_id = 4')
    expectSameRows(sql, suggestion, index)
    // With a fallback that passes, NULL rows would be lost: no rewrite.
    expect(
      suggestRewrites('SELECT id FROM orders WHERE COALESCE(customer_id, 9) > 4', schema, index),
    ).toEqual([])
  })

  it('needs an index, and an integer column for arithmetic', () => {
    expect(suggestRewrites('SELECT id FROM orders WHERE customer_id + 1 = 8', schema)).toEqual([])
    const textIndex = [indexOn('orders', 'status')]
    expect(
      suggestRewrites('SELECT id FROM orders WHERE status + 1 = 8', schema, textIndex),
    ).toEqual([])
  })
})

describe('turn an IN subquery into a join', () => {
  const sql = `SELECT * FROM orders
WHERE customer_id IN (SELECT id FROM customers WHERE id % 2 = 0) AND status <> 'cancelled'`

  it('joins on the unique key and measures it as a hash join', () => {
    const suggestion = only(sql, 'subquery-to-join')
    expect(suggestion.sql).toBe(`SELECT orders.*
FROM orders
JOIN customers ON customers.id = orders.customer_id AND customers.id % 2 = 0
WHERE orders.status <> 'cancelled'`)
    expect(suggestion.algorithm).toBe('hash')
    expectSameRows(sql, suggestion)
    expect(work(suggestion.sql, { joinAlgorithm: 'hash' })).toBeLessThan(work(sql))
  })

  it('renames the joined table when the outer query already uses its name', () => {
    const self =
      'SELECT c.id FROM customers c WHERE c.id IN (SELECT id FROM customers c WHERE id < 9)'
    const suggestion = only(self, 'subquery-to-join')
    expect(suggestion.sql).toContain('JOIN customers c_2 ON c_2.id = c.id AND c_2.id < 9')
    expectSameRows(self, suggestion)
  })

  it('keeps subqueries on a column that is not unique, or with NOT IN', () => {
    const notUnique = 'SELECT id FROM customers WHERE id IN (SELECT customer_id FROM orders)'
    expect(suggestRewrites(notUnique, schema)).toEqual([])
    const negated = 'SELECT id FROM orders WHERE customer_id NOT IN (SELECT id FROM customers)'
    expect(suggestRewrites(negated, schema)).toEqual([])
  })
})

describe('list the columns instead of SELECT *', () => {
  it('drops the copy of each join key and keeps the other columns in order', () => {
    const sql = 'SELECT * FROM customers c JOIN orders o ON o.customer_id = c.id'
    const suggestion = only(sql, 'list-columns')
    expect(suggestion.sql.split('\n')[0]).not.toContain('o.customer_id')
    expect(suggestion.reason).toContain('o.customer_id repeats c.id')
    expectSameRows(sql, suggestion)
    const columns = runQuery(sql, schema, dataset).columns
    expect(suggestion.keep).toHaveLength(columns.length - 1)
  })

  it('keeps both sides of a LEFT JOIN key', () => {
    const sql = 'SELECT * FROM customers c LEFT JOIN orders o ON o.customer_id = c.id'
    expect(suggestRewrites(sql, schema)).toEqual([])
  })
})
