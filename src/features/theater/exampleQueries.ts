import { quoteIdentifier, sameIdentifier } from '../../engine/schema/identifiers'
import type { Schema } from '../../engine/schema/types'

/** A 3-table join over the example shop schema: the roadmap's "Done when" query. */
export const EXAMPLE_JOIN_SQL = `SELECT c.full_name, o.id AS order_id, oi.product_id, oi.quantity
FROM customers c
JOIN orders o ON o.customer_id = c.id
JOIN order_items oi ON oi.order_id = o.id
WHERE oi.quantity > 1
ORDER BY o.id, oi.product_id;`

/** A query that fits the current schema, so the editor never starts empty. */
export function suggestQuery(schema: Schema): string {
  const has = (name: string) => schema.tables.some((table) => sameIdentifier(table.name, name))
  if (has('customers') && has('orders') && has('order_items')) return EXAMPLE_JOIN_SQL
  const first = schema.tables[0]
  return first ? `SELECT *\nFROM ${quoteIdentifier(first.name)}\nLIMIT 20;` : ''
}
