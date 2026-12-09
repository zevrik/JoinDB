import type { Database } from 'sql.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { generateDataset } from '../data/generateDataset'
import type { Dataset, Value } from '../data/types'
import { loadIntoSqlite, normalizeRows, sortRows } from '../../test/sqlite'
import { EXAMPLE_SCHEMA_SQL } from '../schema/exampleSchema'
import { parseSchemaSql } from '../schema/parseSchemaSql'
import type { Schema } from '../schema/types'
import type { IndexDef } from '../index/types'
import { runQuery } from './runQuery'

/** The 3-table join from the roadmap's "Done when", fully ordered so row order is comparable. */
export const THREE_TABLE_JOIN = `SELECT c.full_name, o.id AS order_id, oi.product_id, oi.quantity
FROM customers c
JOIN orders o ON o.customer_id = c.id
JOIN order_items oi ON oi.order_id = o.id
WHERE oi.quantity > 1
ORDER BY o.id, oi.product_id`

/** `ordered` queries are compared row by row; the rest as multisets, since SQL leaves order open. */
const QUERIES: { name: string; sql: string; ordered?: boolean }[] = [
  { name: '3-table join (roadmap "Done when")', sql: THREE_TABLE_JOIN, ordered: true },
  { name: 'select star with a filter', sql: 'SELECT * FROM customers WHERE id <= 10' },
  {
    name: 'AND binds tighter than OR',
    sql: "SELECT id, status FROM orders WHERE status = 'paid' OR status = 'shipped' AND id < 50",
  },
  {
    name: 'parentheses override AND/OR precedence',
    sql: "SELECT id FROM orders WHERE (status = 'paid' OR status = 'shipped') AND id < 50",
  },
  {
    name: 'left join keeps unmatched rows',
    sql: 'SELECT c.id, o.id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL',
  },
  {
    name: 'NULLs sort first ascending',
    sql: 'SELECT c.id, o.id AS order_id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id ORDER BY order_id, c.id',
    ordered: true,
  },
  {
    name: 'group by with aggregates, HAVING and ORDER BY alias',
    sql: `SELECT customer_id, COUNT(*) AS n, MIN(placed_at) AS first_order, MAX(id) AS last_id
      FROM orders GROUP BY customer_id HAVING COUNT(*) >= 2 ORDER BY n DESC, customer_id`,
    ordered: true,
  },
  {
    name: 'sum and average over a join',
    sql: `SELECT p.id, SUM(oi.quantity) AS units, AVG(oi.quantity) AS avg_units
      FROM products p JOIN order_items oi ON oi.product_id = p.id GROUP BY p.id ORDER BY p.id`,
    ordered: true,
  },
  {
    name: 'aggregates without GROUP BY, COUNT DISTINCT',
    sql: 'SELECT COUNT(*), COUNT(DISTINCT customer_id), MIN(id), MAX(id) FROM orders',
  },
  {
    name: 'COUNT over no rows still returns one row',
    sql: 'SELECT COUNT(*), SUM(id) FROM orders WHERE id < 0',
  },
  {
    name: 'GROUP BY over no rows returns no rows',
    sql: 'SELECT status, COUNT(*) FROM orders WHERE id < 0 GROUP BY status',
  },
  {
    name: 'IN, NOT IN, BETWEEN and NOT',
    sql: "SELECT id FROM orders WHERE status IN ('paid', 'delivered') AND id NOT IN (1, 2, 3) AND NOT (customer_id BETWEEN 10 AND 20)",
  },
  {
    name: 'LIKE ignores case, as in SQLite',
    sql: "SELECT id, email FROM customers WHERE email LIKE '%@GMAIL.COM' OR email LIKE 'a%'",
  },
  {
    name: 'arithmetic, integer division and modulo',
    sql: 'SELECT id, id / 3, id % 4, -id, id * 2 + 1 FROM customers WHERE id < 15',
  },
  {
    name: 'string functions and COALESCE / NULLIF',
    sql: "SELECT UPPER(status), LOWER(status), LENGTH(status), COALESCE(NULL, status), NULLIF(status, 'paid') FROM orders WHERE id <= 20",
  },
  { name: 'DISTINCT', sql: 'SELECT DISTINCT status FROM orders' },
  {
    name: 'LIMIT and OFFSET after ORDER BY',
    sql: 'SELECT id, customer_id FROM orders ORDER BY customer_id DESC, id LIMIT 7 OFFSET 3',
    ordered: true,
  },
  {
    name: 'ORDER BY position',
    sql: 'SELECT id, status FROM orders ORDER BY 2 DESC, 1',
    ordered: true,
  },
  {
    name: 'comma join with the condition in WHERE',
    sql: 'SELECT r.id, p.id FROM reviews r, products p WHERE r.product_id = p.id AND r.rating = 5',
  },
  { name: 'booleans compare as 1 and 0', sql: 'SELECT id FROM products WHERE in_stock = TRUE' },
  {
    name: 'ISO dates compare as text',
    sql: "SELECT id, placed_at FROM orders WHERE placed_at >= '2024-01-01' AND placed_at < '2024-07-01'",
  },
  {
    name: 'self join with aliases',
    sql: 'SELECT a.id, b.id FROM customers a JOIN customers b ON b.id = a.id + 1 WHERE a.id < 20',
  },
  {
    name: 'IN subquery',
    sql: 'SELECT id, customer_id FROM orders WHERE customer_id IN (SELECT id FROM customers WHERE id % 3 = 0)',
  },
  {
    name: 'NOT IN subquery that returns a NULL keeps nothing',
    sql: 'SELECT id FROM customers WHERE id NOT IN (SELECT NULLIF(customer_id, 5) FROM orders)',
  },
  {
    name: 'NOT IN subquery without NULLs',
    sql: 'SELECT id FROM customers WHERE id NOT IN (SELECT customer_id FROM orders)',
  },
  {
    name: 'nested IN subqueries',
    sql: `SELECT id FROM customers WHERE id IN (
      SELECT customer_id FROM orders WHERE id IN (SELECT order_id FROM order_items WHERE quantity > 2))`,
  },
  {
    name: 'IN subquery with ORDER BY and LIMIT',
    sql: 'SELECT id FROM orders WHERE customer_id IN (SELECT id FROM customers ORDER BY id DESC LIMIT 5)',
  },
  {
    name: 'IN subquery in a join condition',
    sql: `SELECT c.id, o.id FROM customers c
      JOIN orders o ON o.customer_id = c.id AND o.status IN (SELECT status FROM orders WHERE id <= 3)`,
  },
  {
    name: 'IN subquery over a join',
    sql: `SELECT id FROM products WHERE id IN (
      SELECT oi.product_id FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE o.status = 'paid')`,
  },
  {
    name: 'a doubled quote inside a string is one quote',
    sql: "SELECT id, full_name, 'it''s' FROM customers WHERE full_name LIKE '%''%' OR id < 3",
  },
  {
    name: 'concatenation',
    sql: "SELECT full_name || ' <' || email || '>' FROM customers WHERE id < 5",
  },
]

/** Conditions an index can answer, and edge cases where it must not change the answer. */
const INDEX_QUERIES: { name: string; sql: string; ordered?: boolean }[] = [
  { name: 'index: integer equality', sql: 'SELECT id, status FROM orders WHERE customer_id = 7' },
  { name: 'index: open range', sql: 'SELECT id FROM orders WHERE customer_id > 50' },
  { name: 'index: closed range', sql: 'SELECT id FROM orders WHERE customer_id <= 12' },
  { name: 'index: constant on the left', sql: 'SELECT id FROM orders WHERE 10 >= customer_id' },
  { name: 'index: computed constant', sql: 'SELECT id FROM orders WHERE customer_id = 3 + 4' },
  {
    name: 'index: BETWEEN',
    sql: 'SELECT order_id, product_id, quantity FROM order_items WHERE quantity BETWEEN 2 AND 3',
  },
  {
    name: 'index: IN with duplicates and NULL',
    sql: 'SELECT id FROM orders WHERE customer_id IN (3, 5, 5, NULL, 9)',
  },
  { name: 'index: text equality', sql: "SELECT id FROM orders WHERE status = 'paid'" },
  {
    name: 'index: date range on text',
    sql: "SELECT id, placed_at FROM orders WHERE placed_at >= '2024-06-01' AND id > 20",
  },
  { name: 'index: numeric text constant', sql: "SELECT id FROM orders WHERE customer_id = '7'" },
  {
    name: 'index: text that is not a number',
    sql: "SELECT id FROM orders WHERE customer_id < 'abc' AND id < 30",
  },
  {
    name: 'index: equals NULL matches nothing',
    sql: 'SELECT id FROM orders WHERE customer_id = NULL',
  },
  {
    name: 'index: range join on earlier rows',
    sql: 'SELECT a.id, b.id FROM customers a JOIN customers b ON b.id > a.id WHERE a.id < 5',
  },
  {
    name: 'index: extra ON condition on the inner table',
    sql: "SELECT c.id, o.id FROM customers c JOIN orders o ON o.customer_id = c.id AND o.status = 'paid'",
  },
  {
    name: 'index: WHERE on a LEFT JOIN inner table',
    sql: "SELECT c.id, o.id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.status = 'paid'",
  },
  {
    name: 'index: LEFT JOIN with an extra ON condition',
    sql: "SELECT c.id, o.id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id AND o.status = 'paid'",
  },
]

let schema: Schema
let dataset: Dataset
let db: Database

beforeAll(async () => {
  const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
  if (!parsed.ok) throw new Error(parsed.error.message)
  schema = parsed.schema
  const byName = (name: string) => schema.tables.find((table) => table.name === name)?.id ?? ''
  const rowCounts = {
    [byName('customers')]: 60,
    [byName('products')]: 40,
    [byName('orders')]: 150,
    [byName('order_items')]: 300,
    [byName('reviews')]: 120,
  }
  dataset = generateDataset(schema, { seed: 5, rowCounts, generators: {} }).dataset
  db = await loadIntoSqlite(schema, dataset)
})

function expectSameAsSqlite(engineRows: readonly Value[][], sql: string, ordered = false) {
  const engine = normalizeRows(engineRows)
  const sqlite = normalizeRows(db.exec(sql)[0]?.values ?? [])
  if (ordered) expect(engine).toEqual(sqlite)
  else expect(sortRows(engine)).toEqual(sortRows(sqlite))
}

const everyColumn = (): IndexDef[] =>
  schema.tables.flatMap((table) =>
    table.columns.map((column) => ({ tableId: table.id, columnId: column.id })),
  )

describe('runQuery matches SQLite on the same data', () => {
  it.each([...QUERIES, ...INDEX_QUERIES])('$name', ({ sql, ordered }) => {
    expectSameAsSqlite(runQuery(sql, schema, dataset).rows, sql, ordered)
  })

  it('returns real rows for the 3-table join, not an empty match', () => {
    expect(runQuery(THREE_TABLE_JOIN, schema, dataset).rows.length).toBeGreaterThan(20)
  })
})

describe('with an index on every column, runQuery still matches SQLite', () => {
  it.each([...QUERIES, ...INDEX_QUERIES])('$name', ({ sql, ordered }) => {
    const run = runQuery(sql, schema, dataset, { indexes: everyColumn() })
    expectSameAsSqlite(run.rows, sql, ordered)
  })

  it('reads far fewer rows for the 3-table join through its foreign-key indexes', () => {
    const plain = runQuery(THREE_TABLE_JOIN, schema, dataset)
    const indexed = runQuery(THREE_TABLE_JOIN, schema, dataset, { indexes: everyColumn() })
    expect(indexed.usedIndexes).toEqual(['idx_orders_customer_id', 'idx_order_items_order_id'])
    expect(indexed.cost.rowsExamined * 20).toBeLessThan(plain.cost.rowsExamined)
  })
})

/** Joins on keys of mixed types, duplicates and NULLs, where hash and merge joins could slip. */
const JOIN_QUERIES: { name: string; sql: string; ordered?: boolean }[] = [
  {
    name: 'join: numeric text key against numbers',
    sql: "SELECT a.id, b.id FROM customers a JOIN customers b ON b.id = a.id || '' WHERE a.id < 30",
  },
  {
    name: 'join: duplicate keys on both sides',
    sql: 'SELECT a.id, b.id FROM orders a JOIN orders b ON b.status = a.status WHERE a.id < 20',
  },
  {
    name: 'join: computed key on the outer side',
    sql: 'SELECT a.id, b.id FROM customers a JOIN customers b ON b.id = a.id + 1',
  },
  {
    name: 'join: LEFT JOIN with NULL keys',
    sql: 'SELECT c.id, o.id FROM customers c LEFT JOIN orders o ON o.customer_id = NULLIF(c.id, 3)',
  },
  {
    name: 'join: hashed join then a LIMIT',
    sql: 'SELECT o.id, oi.product_id FROM orders o JOIN order_items oi ON oi.order_id = o.id LIMIT 15',
  },
]

const ALGORITHMS = ['hash', 'merge'] as const
const ALL_QUERIES = [...QUERIES, ...INDEX_QUERIES, ...JOIN_QUERIES]

describe.each(ALGORITHMS)('with %s joins, runQuery still matches SQLite', (joinAlgorithm) => {
  it.each(ALL_QUERIES)('$name', ({ sql, ordered }) => {
    // LIMIT without ORDER BY may keep different rows; only the count is defined.
    const run = runQuery(sql, schema, dataset, { joinAlgorithm })
    if (/LIMIT/.test(sql) && !/ORDER BY/.test(sql)) {
      expect(run.rows).toHaveLength(db.exec(sql)[0]?.values.length ?? 0)
    } else expectSameAsSqlite(run.rows, sql, ordered)
  })

  it.each(ALL_QUERIES)('$name, with an index on every column', ({ sql, ordered }) => {
    const run = runQuery(sql, schema, dataset, { joinAlgorithm, indexes: everyColumn() })
    if (/LIMIT/.test(sql) && !/ORDER BY/.test(sql)) {
      expect(run.rows).toHaveLength(db.exec(sql)[0]?.values.length ?? 0)
    } else expectSameAsSqlite(run.rows, sql, ordered)
  })
})

describe('nested loop joins on the extra join queries', () => {
  it.each(JOIN_QUERIES.filter(({ sql }) => !/LIMIT/.test(sql)))('$name', ({ sql, ordered }) => {
    expectSameAsSqlite(runQuery(sql, schema, dataset).rows, sql, ordered)
  })
})

describe('hash and merge joins do less work than nested loops', () => {
  it('reads each table once for the 3-table join', () => {
    const nested = runQuery(THREE_TABLE_JOIN, schema, dataset, { maxRecordedSteps: 0 })
    for (const joinAlgorithm of ALGORITHMS) {
      const run = runQuery(THREE_TABLE_JOIN, schema, dataset, {
        joinAlgorithm,
        maxRecordedSteps: 0,
      })
      // 60 customers + 150 orders + 300 order items, each read once.
      expect(run.cost.rowsExamined).toBe(510)
      expect(run.cost.rowsExamined * 50).toBeLessThan(nested.cost.rowsExamined)
      expect(run.plan.filter((node) => node.algorithm === joinAlgorithm)).toHaveLength(2)
    }
  })

  it('keeps a join with no equality as a nested loop', () => {
    const sql = 'SELECT a.id, b.id FROM customers a JOIN customers b ON b.id > a.id WHERE a.id < 5'
    const run = runQuery(sql, schema, dataset, { joinAlgorithm: 'hash' })
    expect(run.plan.find((node) => node.kind === 'join')).toMatchObject({
      label: 'Nested loop join',
      algorithm: 'nested',
    })
  })
})

describe("the theater's watchable size", () => {
  it('records the whole 3-table join at 20 rows per table, and it matches SQLite', async () => {
    const rowCounts = Object.fromEntries(schema.tables.map((table) => [table.id, 20]))
    const small = generateDataset(schema, { seed: 5, rowCounts, generators: {} }).dataset
    const run = runQuery(THREE_TABLE_JOIN, schema, small)
    expect(run.truncated).toBe(false)
    expect(run.steps.filter((step) => step.type === 'emit')).toHaveLength(run.rows.length)
    expect(run.rows.length).toBeGreaterThan(0)

    const sqlite = await loadIntoSqlite(schema, small)
    expect(normalizeRows(run.rows)).toEqual(
      normalizeRows(sqlite.exec(THREE_TABLE_JOIN)[0]?.values ?? []),
    )
    sqlite.close()
  })
})
