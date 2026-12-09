import type { Value } from '../data/types'
import { quoteIdentifier } from '../schema/identifiers'
import type { ExprOf } from './types'

/** Writes an expression back as SQL text, for result column names and plan details. */
export function formatExpr<C extends { kind: 'column' | 'output' }>(
  expr: ExprOf<C>,
  formatColumn: (column: C) => string,
  formatSubquery: (index: number) => string = () => 'SELECT …',
): string {
  const format = (inner: ExprOf<C>): string => formatExpr(inner, formatColumn, formatSubquery)
  const level = precedence(expr)
  // Parentheses only where SQL would otherwise group differently, so the text reads back the same.
  const wrap = (inner: ExprOf<C>): string =>
    precedence(inner) < level ? `(${format(inner)})` : format(inner)
  // The right side of - or / also needs them at the same level: a - (b - c).
  const wrapRight = (inner: ExprOf<C>): string =>
    precedence(inner) < level || (precedence(inner) === level && !associative(expr, inner))
      ? `(${format(inner)})`
      : format(inner)

  switch (expr.kind) {
    case 'literal':
      return formatLiteral(expr.value)
    case 'negate':
      return `-${wrap(expr.operand)}`
    case 'not':
      return `NOT ${wrap(expr.operand)}`
    case 'and':
    case 'or':
      return `${wrap(expr.left)} ${expr.kind.toUpperCase()} ${wrapRight(expr.right)}`
    case 'compare':
    case 'arithmetic':
      return `${wrap(expr.left)} ${expr.op} ${wrapRight(expr.right)}`
    case 'concat':
      return `${wrap(expr.left)} || ${wrapRight(expr.right)}`
    case 'like':
      return `${wrap(expr.operand)} ${expr.negated ? 'NOT LIKE' : 'LIKE'} ${format(expr.pattern)}`
    case 'isNull':
      return `${wrap(expr.operand)} IS ${expr.negated ? 'NOT NULL' : 'NULL'}`
    case 'in':
      return `${wrap(expr.operand)} ${expr.negated ? 'NOT IN' : 'IN'} (${expr.list.map(format).join(', ')})`
    case 'inSubquery':
      return `${wrap(expr.operand)} ${expr.negated ? 'NOT IN' : 'IN'} (${formatSubquery(expr.subquery)})`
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

/** How tightly an operator binds: higher numbers group first. */
function precedence<C extends { kind: 'column' | 'output' }>(expr: ExprOf<C>): number {
  switch (expr.kind) {
    case 'or':
      return 1
    case 'and':
      return 2
    case 'not':
      return 3
    case 'compare':
    case 'like':
    case 'isNull':
    case 'in':
    case 'inSubquery':
    case 'between':
      return 4
    case 'arithmetic':
      return expr.op === '+' || expr.op === '-' ? 6 : 7
    case 'concat':
      return 8
    case 'negate':
      return 9
    default:
      return 10
  }
}

/** True when `parent op (child)` means the same as `parent op child`, as for + after +. */
function associative<C extends { kind: 'column' | 'output' }>(
  parent: ExprOf<C>,
  child: ExprOf<C>,
): boolean {
  if (parent.kind === 'and' || parent.kind === 'or' || parent.kind === 'concat') {
    return child.kind === parent.kind
  }
  if (parent.kind === 'arithmetic' && child.kind === 'arithmetic') {
    return (parent.op === '+' && child.op === '+') || (parent.op === '*' && child.op === '*')
  }
  return false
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
