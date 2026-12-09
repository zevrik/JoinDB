import { quoteIdentifier, sameIdentifier } from '../../engine/schema/identifiers'
import type { Schema } from '../../engine/schema/types'

export type SlowQuery = { label: string; sql: string }

/** One slow query per rewrite rule, over the example shop schema. */
export const SHOP_SLOW_QUERIES: readonly SlowQuery[] = [
  {
    label: 'Comma join',
    // Every combination of the three tables is built before WHERE throws most of them away.
    sql: `SELECT c.full_name, oi.quantity
FROM customers c, orders o, order_items oi
WHERE o.customer_id = c.id
  AND oi.order_id = o.id
  AND oi.quantity > 1;`,
  },
  {
    label: 'Subquery',
    sql: `SELECT id, status
FROM orders
WHERE customer_id IN (SELECT id FROM customers WHERE id % 2 = 0);`,
  },
  {
    label: 'Function on a column',
    sql: `SELECT id, status
FROM orders
WHERE customer_id + 1 = 8;`,
  },
  {
    label: 'SELECT *',
    sql: `SELECT *
FROM customers c
JOIN orders o ON o.customer_id = c.id;`,
  },
]

/** Slow queries that fit the current schema, so the editor never starts empty. */
export function slowQueries(schema: Schema): readonly SlowQuery[] {
  const has = (name: string) => schema.tables.some((table) => sameIdentifier(table.name, name))
  if (has('customers') && has('orders') && has('order_items')) return SHOP_SLOW_QUERIES
  const [first, second] = schema.tables
  if (!first) return []
  const a = quoteIdentifier(first.name)
  const b = second ? quoteIdentifier(second.name) : a
  return [{ label: 'Comma join', sql: `SELECT *\nFROM ${a} x, ${b} y;` }]
}
