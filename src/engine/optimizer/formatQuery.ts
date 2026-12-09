import { quoteIdentifier } from '../schema/identifiers'
import { formatColumnName, formatExpr } from '../query/formatExpr'
import type { Expr, FromItem, SelectItem, SelectQuery } from '../query/types'

const JOIN_WORDS = { inner: 'JOIN', left: 'LEFT JOIN', cross: 'CROSS JOIN' } as const

/**
 * Writes a parsed SELECT back as SQL that parses to the same query: one clause per line, or on
 * one line for a subquery.
 */
export function formatQuery(query: SelectQuery, inline = false): string {
  const expr = (value: Expr) => formatQueryExpr(value, query)
  const clauses = [
    `SELECT ${query.distinct ? 'DISTINCT ' : ''}${query.columns.map((item) => selectItem(item, query)).join(', ')}`,
    ...fromClauses(query.from, query),
  ]
  if (query.where) clauses.push(`WHERE ${expr(query.where)}`)
  if (query.groupBy.length > 0) clauses.push(`GROUP BY ${query.groupBy.map(expr).join(', ')}`)
  if (query.having) clauses.push(`HAVING ${expr(query.having)}`)
  if (query.orderBy.length > 0) {
    const items = query.orderBy.map((item) => {
      const nulls = item.nulls ? ` NULLS ${item.nulls.toUpperCase()}` : ''
      return `${expr(item.expr)}${item.descending ? ' DESC' : ''}${nulls}`
    })
    clauses.push(`ORDER BY ${items.join(', ')}`)
  }
  if (query.limit !== null) clauses.push(`LIMIT ${query.limit}`)
  if (query.offset > 0) clauses.push(`OFFSET ${query.offset}`)
  return clauses.join(inline ? ' ' : '\n')
}

/** An expression of `query`, with its subqueries written out in full. */
export function formatQueryExpr(expr: Expr, query: SelectQuery): string {
  return formatExpr(
    expr,
    (column) => formatColumnName(column.table, column.name),
    (index) => {
      const subquery = query.subqueries[index]
      return subquery ? formatQuery(subquery, true) : 'SELECT NULL'
    },
  )
}

function selectItem(item: SelectItem, query: SelectQuery): string {
  if (item.kind === 'star') return item.table ? `${quoteIdentifier(item.table)}.*` : '*'
  const text = formatQueryExpr(item.expr, query)
  return item.alias ? `${text} AS ${quoteIdentifier(item.alias)}` : text
}

function fromClauses(from: readonly FromItem[], query: SelectQuery): string[] {
  const clauses: string[] = []
  // Commas only while no JOIN … ON came first: the parser reads a comma after ON as part of it.
  let commas = true
  from.forEach((item, index) => {
    const table = quoteIdentifier(item.table)
    const name =
      item.alias && item.alias !== item.table ? `${table} ${quoteIdentifier(item.alias)}` : table
    if (index === 0) {
      clauses.push(`FROM ${name}`)
      return
    }
    if (item.join === 'cross' && !item.on && commas) {
      const last = clauses.length - 1
      clauses[last] = `${clauses[last] ?? ''}, ${name}`
      return
    }
    commas = false
    const on = item.on ? ` ON ${formatQueryExpr(item.on, query)}` : ''
    const word = item.join === 'cross' && item.on ? 'JOIN' : JOIN_WORDS[item.join]
    clauses.push(`${word} ${name}${on}`)
  })
  return clauses
}
