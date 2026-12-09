import type { Value } from '../data/types'
import { quoteIdentifier } from '../schema/identifiers'
import type { ExprOf } from './types'

/** Writes an expression back as SQL text, for result column names and plan details. */
export function formatExpr<C extends { kind: 'column' | 'output' }>(
  expr: ExprOf<C>,
  formatColumn: (column: C) => string,
): string {
  const format = (inner: ExprOf<C>): string => formatExpr(inner, formatColumn)
  // Wraps nested operators so the text reads unambiguously.
  const wrap = (inner: ExprOf<C>): string =>
    inner.kind === 'and' || inner.kind === 'or' ? `(${format(inner)})` : format(inner)

  switch (expr.kind) {
    case 'literal':
      return formatLiteral(expr.value)
    case 'negate':
      return `-${wrap(expr.operand)}`
    case 'not':
      return `NOT ${wrap(expr.operand)}`
    case 'and':
    case 'or':
      return `${wrap(expr.left)} ${expr.kind.toUpperCase()} ${wrap(expr.right)}`
    case 'compare':
    case 'arithmetic':
      return `${wrap(expr.left)} ${expr.op} ${wrap(expr.right)}`
    case 'concat':
      return `${wrap(expr.left)} || ${wrap(expr.right)}`
    case 'like':
      return `${wrap(expr.operand)} ${expr.negated ? 'NOT LIKE' : 'LIKE'} ${format(expr.pattern)}`
    case 'isNull':
      return `${wrap(expr.operand)} IS ${expr.negated ? 'NOT NULL' : 'NULL'}`
    case 'in':
      return `${wrap(expr.operand)} ${expr.negated ? 'NOT IN' : 'IN'} (${expr.list.map(format).join(', ')})`
    case 'between':
      return `${wrap(expr.operand)} ${expr.negated ? 'NOT BETWEEN' : 'BETWEEN'} ${format(expr.low)} AND ${format(expr.high)}`
    case 'function':
      return `${expr.name}(${expr.args.map(format).join(', ')})`
    case 'aggregate':
      return `${expr.name}(${expr.distinct ? 'DISTINCT ' : ''}${expr.arg ? format(expr.arg) : '*'})`
    default:
      return formatColumn(expr)
  }
}

function formatLiteral(value: Value): string {
  if (value === null) return 'NULL'
  if (typeof value === 'string') return `'${value.replaceAll("'", "''")}'`
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  return String(value)
}

export function formatColumnName(table: string | null, name: string): string {
  return table ? `${quoteIdentifier(table)}.${quoteIdentifier(name)}` : quoteIdentifier(name)
}
