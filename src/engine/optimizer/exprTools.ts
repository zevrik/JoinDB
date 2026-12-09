import { sameIdentifier } from '../schema/identifiers'
import type { BoundQuery } from '../query/bindQuery'
import type { ComparisonOp, Expr, NameRef, SelectItem, SelectQuery } from '../query/types'

/** `a AND b AND c` as [a, b, c]. */
export function splitAnd(expr: Expr | null): Expr[] {
  if (!expr) return []
  if (expr.kind === 'and') return [...splitAnd(expr.left), ...splitAnd(expr.right)]
  return [expr]
}

/** The parts joined back with AND, or null for none. */
export function joinAnd(parts: readonly Expr[]): Expr | null {
  return parts.reduce<Expr | null>(
    (tree, part) => (tree ? { kind: 'and', left: tree, right: part } : part),
    null,
  )
}

export const FLIPPED: Record<ComparisonOp, ComparisonOp> = {
  '=': '=',
  '<>': '<>',
  '<': '>',
  '<=': '>=',
  '>': '<',
  '>=': '<=',
}

/** Rebuilds an expression with every column reference replaced. Subqueries keep their own scope. */
export function mapColumns(expr: Expr, replace: (ref: NameRef) => Expr): Expr {
  const map = (inner: Expr) => mapColumns(inner, replace)
  switch (expr.kind) {
    case 'column':
      return replace(expr)
    case 'literal':
      return expr
    case 'negate':
    case 'not':
    case 'isNull':
    case 'inSubquery':
      return { ...expr, operand: map(expr.operand) }
    case 'and':
    case 'or':
    case 'concat':
    case 'compare':
    case 'arithmetic':
      return { ...expr, left: map(expr.left), right: map(expr.right) }
    case 'like':
      return { ...expr, operand: map(expr.operand), pattern: map(expr.pattern) }
    case 'in':
      return { ...expr, operand: map(expr.operand), list: expr.list.map(map) }
    case 'between':
      return { ...expr, operand: map(expr.operand), low: map(expr.low), high: map(expr.high) }
    case 'function':
      return { ...expr, args: expr.args.map(map) }
    case 'aggregate':
      return { ...expr, arg: expr.arg ? map(expr.arg) : null }
  }
}

/**
 * The query with every column written as `alias.column`, so adding a table cannot make a name
 * ambiguous, and `*` written per table, so it keeps meaning the same columns.
 */
export function qualifyQuery(query: SelectQuery, bound: BoundQuery): SelectQuery {
  const outputNames = bound.outputs.map((output) => output.name)
  const resolve =
    (visible: number) =>
    (ref: NameRef): Expr => {
      if (ref.table) return ref
      const matches = bound.sources
        .slice(0, visible)
        .filter((source) => source.columns.some((name) => sameIdentifier(name, ref.name)))
      const [match] = matches
      return matches.length === 1 && match ? { ...ref, table: match.alias } : ref
    }
  const all = resolve(bound.sources.length)
  const qualify = (expr: Expr) => mapColumns(expr, all)
  // ORDER BY a result name stays a result name.
  const qualifyOrder = (expr: Expr) =>
    expr.kind === 'column' &&
    !expr.table &&
    outputNames.some((name) => sameIdentifier(name, expr.name))
      ? expr
      : qualify(expr)

  return {
    ...query,
    columns: query.columns.flatMap((item): SelectItem[] => {
      if (item.kind === 'expr') return [{ ...item, expr: qualify(item.expr) }]
      if (item.table) return [item]
      return bound.sources.map((source) => ({ kind: 'star' as const, table: source.alias }))
    }),
    from: query.from.map((item, index) => ({
      ...item,
      on: item.on ? mapColumns(item.on, resolve(index + 1)) : null,
    })),
    where: query.where ? qualify(query.where) : null,
    groupBy: query.groupBy.map(qualify),
    having: query.having ? qualify(query.having) : null,
    orderBy: query.orderBy.map((item) => ({ ...item, expr: qualifyOrder(item.expr) })),
  }
}

/** A number written in the query, such as 7 or -7. */
export function numberLiteral(expr: Expr): number | null {
  if (expr.kind === 'literal' && typeof expr.value === 'number') return expr.value
  if (expr.kind === 'negate') {
    const inner = numberLiteral(expr.operand)
    return inner === null ? null : -inner
  }
  return null
}
