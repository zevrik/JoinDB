import initSqlJs, { type Database, type SqlJsStatic, type SqlValue } from 'sql.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { generateDataset } from '../data/generateDataset'
import type { Dataset, Value } from '../data/types'
import { EXAMPLE_SCHEMA_SQL } from '../schema/exampleSchema'
import { generateSchemaSql } from '../schema/generateSchemaSql'
import { parseSchemaSql } from '../schema/parseSchemaSql'
import type { Schema } from '../schema/types'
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
    name: 'concatenation',
    sql: "SELECT full_name || ' <' || email || '>' FROM customers WHERE id < 5",
  },
]

let schema: Schema
let dataset: Dataset
let db: Database
let SQL: SqlJsStatic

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
  SQL = await initSqlJs()
  db = loadIntoSqlite(schema, dataset)
})

function loadIntoSqlite(schema: Schema, dataset: Dataset): Database {
  const database = new SQL.Database()
  database.run(generateSchemaSql(schema))
  for (const data of dataset.tables) {
    const table = schema.tables.find((candidate) => candidate.id === data.tableId)
    if (!table) continue
    const marks = table.columns.map(() => '?').join(', ')
    const insert = database.prepare(
      `INSERT INTO ${table.name} (${table.columns.map((c) => c.name).join(', ')}) VALUES (${marks})`,
    )
    for (let row = 0; row < data.rowCount; row += 1) {
      insert.run(table.columns.map((column) => toSql(data.columns[column.id]?.[row] ?? null)))
    }
    insert.free()
  }
  return database
}

function toSql(value: Value): SqlValue {
  return typeof value === 'boolean' ? (value ? 1 : 0) : value
}

/** SQLite has no booleans and stores floats with full precision; compare on common ground. */
function normalize(rows: readonly (readonly (Value | SqlValue)[])[]): (string | number | null)[][] {
  return rows.map((row) =>
    row.map((value) => {
      if (typeof value === 'boolean') return value ? 1 : 0
      if (typeof value === 'number') return Number(value.toPrecision(12))
      if (value instanceof Uint8Array) return String(value)
      return value
    }),
  )
}

const sortRows = (rows: (string | number | null)[][]) =>
  [...rows].sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1))

describe('runQuery matches SQLite on the same data', () => {
  it.each(QUERIES)('$name', ({ sql, ordered }) => {
    const engine = normalize(runQuery(sql, schema, dataset).rows)
    const sqlite = normalize(db.exec(sql)[0]?.values ?? [])
    expect(engine.length).toBeGreaterThanOrEqual(0)
    if (ordered) expect(engine).toEqual(sqlite)
    else expect(sortRows(engine)).toEqual(sortRows(sqlite))
  })

  it('returns real rows for the 3-table join, not an empty match', () => {
    expect(runQuery(THREE_TABLE_JOIN, schema, dataset).rows.length).toBeGreaterThan(20)
  })
})

describe("the theater's watchable size", () => {
  it('records the whole 3-table join at 20 rows per table, and it matches SQLite', () => {
    const rowCounts = Object.fromEntries(schema.tables.map((table) => [table.id, 20]))
    const small = generateDataset(schema, { seed: 5, rowCounts, generators: {} }).dataset
    const run = runQuery(THREE_TABLE_JOIN, schema, small)
    expect(run.truncated).toBe(false)
    expect(run.steps.filter((step) => step.type === 'emit')).toHaveLength(run.rows.length)
    expect(run.rows.length).toBeGreaterThan(0)

    const sqlite = loadIntoSqlite(schema, small)
    expect(normalize(run.rows)).toEqual(normalize(sqlite.exec(THREE_TABLE_JOIN)[0]?.values ?? []))
    sqlite.close()
  })
})
