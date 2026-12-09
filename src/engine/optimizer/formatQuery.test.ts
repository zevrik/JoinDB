import { describe, expect, it } from 'vitest'
import { parseQuery } from '../query/parseQuery'
import { formatQuery } from './formatQuery'

const QUERIES = [
  'SELECT * FROM customers WHERE id <= 10',
  "SELECT id, status FROM orders WHERE status = 'paid' OR status = 'shipped' AND id < 50",
  "SELECT id FROM orders WHERE (status = 'paid' OR status = 'shipped') AND id < 50",
  'SELECT c.id, o.id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL',
  `SELECT customer_id, COUNT(*) AS n, MIN(placed_at) AS first_order FROM orders
    GROUP BY customer_id HAVING COUNT(*) >= 2 ORDER BY n DESC, customer_id NULLS LAST`,
  'SELECT COUNT(DISTINCT customer_id) FROM orders',
  "SELECT id FROM orders WHERE status IN ('paid', 'it''s') AND NOT (customer_id BETWEEN 10 AND 20)",
  "SELECT id FROM customers WHERE email NOT LIKE '%@x.com' AND email IS NOT NULL",
  'SELECT id, (id + 1) * 2, id - (3 - 1), -(id + 1), id / 3 % 4 FROM customers',
  "SELECT full_name || ' <' || email || '>' FROM customers",
  'SELECT DISTINCT status FROM orders ORDER BY 1 DESC LIMIT 7 OFFSET 3',
  'SELECT r.id, p.id FROM reviews r, products p WHERE r.product_id = p.id',
  'SELECT a.id FROM customers a CROSS JOIN customers b JOIN orders o ON o.customer_id = b.id',
  'SELECT COALESCE(NULL, status), NULLIF(status, TRUE) FROM orders',
  `SELECT id FROM customers WHERE id IN (
    SELECT customer_id FROM orders WHERE id NOT IN (SELECT order_id FROM order_items LIMIT 3))`,
  'SELECT "select" FROM "order"',
]

describe('formatQuery', () => {
  it.each(QUERIES)('writes SQL that parses back to the same query: %s', (sql) => {
    const query = parseQuery(sql)
    expect(parseQuery(formatQuery(query))).toEqual(query)
  })

  it('puts one clause on each line', () => {
    const sql = 'SELECT c.id FROM customers c JOIN orders o ON o.customer_id = c.id WHERE c.id < 5'
    expect(formatQuery(parseQuery(sql))).toBe(
      'SELECT c.id\nFROM customers c\nJOIN orders o ON o.customer_id = c.id\nWHERE c.id < 5',
    )
  })
})
