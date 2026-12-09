import { describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { EXAMPLE_SCHEMA_SQL } from '../schema/exampleSchema'
import { parseSchemaSql } from '../schema/parseSchemaSql'
import { bindQuery } from './bindQuery'
import { parseQuery } from './parseQuery'

const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
if (!parsed.ok) throw new Error(parsed.error.message)
const schema = parsed.schema

const bind = (sql: string) => bindQuery(parseQuery(sql), schema)

describe('bindQuery', () => {
  it('expands * into every column of every source, in FROM order', () => {
    const query = bind('SELECT * FROM customers c JOIN orders o ON o.customer_id = c.id')
    expect(query.outputs.map((output) => output.name)).toEqual([
      'id',
      'email',
      'full_name',
      'created_at',
      'id',
      'customer_id',
      'status',
      'placed_at',
    ])
  })

  it('names unaliased expressions after their SQL', () => {
    const query = bind('SELECT COUNT(*), price * 2, id FROM products GROUP BY id, price')
    expect(query.outputs.map((output) => output.name)).toEqual(['COUNT(*)', 'price * 2', 'id'])
  })

  it('resolves ORDER BY result names and positions to result columns', () => {
    const query = bind('SELECT id AS ident, status FROM orders ORDER BY ident, 2')
    expect(query.orderBy.map((item) => item.expr)).toEqual([
      { kind: 'output', index: 0 },
      { kind: 'output', index: 1 },
    ])
  })

  it('marks queries with GROUP BY or aggregates as aggregated', () => {
    expect(bind('SELECT COUNT(*) FROM orders').aggregated).toBe(true)
    expect(bind('SELECT status FROM orders GROUP BY status').aggregated).toBe(true)
    expect(bind('SELECT status FROM orders').aggregated).toBe(false)
  })

  it.each([
    ['SELECT * FROM shoppers', /Table "shoppers" does not exist\. Tables: customers, products/],
    ['SELECT nope FROM orders', /Column "nope" does not exist in orders/],
    ['SELECT o.nope FROM orders o', /Column "o.nope" does not exist/],
    [
      'SELECT id FROM customers c JOIN orders o ON o.customer_id = c.id',
      /Column "id" is ambiguous\. Write c\.id or o\.id/,
    ],
    ['SELECT * FROM orders o JOIN orders o ON o.id = o.id', /"o" appears twice in FROM/],
    [
      'SELECT * FROM customers c JOIN orders o ON o.id = oi.order_id JOIN order_items oi ON oi.order_id = o.id',
      /"oi" is joined later/,
    ],
    ['SELECT status, id FROM orders GROUP BY status', /orders\.id must be in GROUP BY/],
    ['SELECT id FROM orders WHERE COUNT(*) > 1', /cannot be used in WHERE/],
    ['SELECT COUNT(MAX(id)) FROM orders', /cannot contain another aggregate/],
    ['SELECT id FROM orders HAVING id > 1', /HAVING needs GROUP BY/],
    ['SELECT SQRT(id) FROM orders', /Unknown function SQRT/],
    ['SELECT constructor(id) FROM orders', /Unknown function CONSTRUCTOR/],
    ['SELECT id FROM orders ORDER BY 3', /ORDER BY 3 is out of range/],
  ])('rejects %s', (sql, message) => {
    expect(() => bind(sql)).toThrow(message)
  })
})
