import { quoteIdentifier, sameIdentifier } from '../../engine/schema/identifiers'
import type { Schema } from '../../engine/schema/types'

/** The same question three ways over the example shop schema. */
export const SHOP_QUERIES = [
  `SELECT c.full_name, oi.quantity
FROM customers c
JOIN orders o ON o.customer_id = c.id
JOIN order_items oi ON oi.order_id = o.id;`,
  // Every combination of the three tables is built before WHERE filters it: cubic growth.
  `SELECT c.full_name, oi.quantity
FROM customers c, orders o, order_items oi
WHERE o.customer_id = c.id
  AND oi.order_id = o.id;`,
  `SELECT c.full_name, oi.quantity
FROM order_items oi
JOIN orders o ON o.id = oi.order_id
JOIN customers c ON c.id = o.customer_id;`,
] as const

/** Queries that fit the current schema, so the comparison never starts empty. */
export function suggestQueries(schema: Schema): string[] {
  const has = (name: string) => schema.tables.some((table) => sameIdentifier(table.name, name))
  if (has('customers') && has('orders') && has('order_items')) return [...SHOP_QUERIES]
  const [first, second] = schema.tables
  if (!first) return ['', '']
  const a = quoteIdentifier(first.name)
  const pairs = second
    ? `SELECT COUNT(*) AS pairs\nFROM ${a}, ${quoteIdentifier(second.name)};`
    : `SELECT COUNT(*) AS pairs\nFROM ${a} x, ${a} y;`
  return [`SELECT COUNT(*) AS total\nFROM ${a};`, pairs]
}
