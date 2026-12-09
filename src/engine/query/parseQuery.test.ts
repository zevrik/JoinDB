import { describe, expect, it } from 'vitest'
import { formatExpr, formatColumnName } from './formatExpr'
import { parseQuery } from './parseQuery'
import type { Expr } from './types'

const where = (condition: string): string => {
  const query = parseQuery(`SELECT 1 FROM t WHERE ${condition}`)
  if (!query.where) throw new Error('no WHERE')
  return show(query.where)
}

/** Writes the tree with every AND/OR in parentheses, to make grouping visible. */
function show(expr: Expr): string {
  if (expr.kind === 'and' || expr.kind === 'or') {
    return `(${show(expr.left)} ${expr.kind.toUpperCase()} ${show(expr.right)})`
  }
  return formatExpr(expr, (column) =>
    column.kind === 'column' ? formatColumnName(column.table, column.name) : '',
  )
}

describe('parseQuery', () => {
  it('makes AND bind tighter than OR, fixing the parser', () => {
    expect(where('a = 1 OR b = 2 AND c = 3')).toBe('(a = 1 OR (b = 2 AND c = 3))')
    expect(where('a = 1 AND b = 2 OR c = 3 AND d = 4')).toBe(
      '((a = 1 AND b = 2) OR (c = 3 AND d = 4))',
    )
    expect(where('a OR b OR c AND d')).toBe('((a OR b) OR (c AND d))')
  })

  it('keeps groups written in parentheses', () => {
    expect(where('(a = 1 OR b = 2) AND c = 3')).toBe('((a = 1 OR b = 2) AND c = 3)')
    expect(where('NOT (a = 1 OR b = 2) AND c IS NULL')).toBe('(NOT (a = 1 OR b = 2) AND c IS NULL)')
  })

  it('reads joins, aliases, grouping, ordering and limits', () => {
    const query = parseQuery(`SELECT DISTINCT c.name AS who, COUNT(*) n
      FROM customers c JOIN orders o ON o.customer_id = c.id LEFT JOIN items i ON i.order_id = o.id CROSS JOIN tags
      GROUP BY c.name HAVING COUNT(*) > 1 ORDER BY n DESC NULLS LAST, 1 LIMIT 10 OFFSET 5`)
    expect(query.distinct).toBe(true)
    expect(query.columns).toMatchObject([
      { kind: 'expr', alias: 'who' },
      { kind: 'expr', alias: 'n', expr: { kind: 'aggregate', name: 'COUNT', arg: null } },
    ])
    expect(query.from.map((item) => [item.table, item.alias, item.join])).toEqual([
      ['customers', 'c', 'inner'],
      ['orders', 'o', 'inner'],
      ['items', 'i', 'left'],
      ['tags', null, 'cross'],
    ])
    expect(query.orderBy).toMatchObject([
      { descending: true, nulls: 'last' },
      { descending: false, nulls: null },
    ])
    expect([query.limit, query.offset]).toEqual([10, 5])
  })

  it('reads star selections', () => {
    expect(parseQuery('SELECT *, p.* FROM products p').columns).toEqual([
      { kind: 'star', table: null },
      { kind: 'star', table: 'p' },
    ])
  })

  it.each([
    ['INSERT INTO t VALUES (1)', /Only SELECT/],
    ['SELECT 1; SELECT 2', /one SELECT statement/],
    ['SELECT * FROM a RIGHT JOIN b ON a.id = b.id', /RIGHT JOIN is not supported/],
    ['SELECT * FROM a WHERE x IN (SELECT y FROM b)', /Subqueries are not supported/],
    ['SELECT * FROM (SELECT 1) s', /Subqueries in FROM/],
    ['SELECT a FROM t UNION SELECT b FROM u', /UNION/],
    ['SELECT CASE WHEN a THEN 1 END FROM t', /CASE/],
    ['SELECT SUM(*) FROM t', /Only COUNT\(\*\)/],
    ['SELECT 1 FROM a JOIN b ON a.id = b.id, c', /comma after JOIN … ON/],
    ['SELEC 1', /Unexpected/],
  ])('rejects %s with a clear message', (sql, message) => {
    expect(() => parseQuery(sql)).toThrow(message)
  })

  it('reports the line of a syntax error', () => {
    try {
      parseQuery('SELECT id\nFROM orders\nWHERE id = = 1')
      throw new Error('expected a syntax error')
    } catch (error) {
      expect(error).toMatchObject({ name: 'QueryError', line: 3 })
    }
  })
})
