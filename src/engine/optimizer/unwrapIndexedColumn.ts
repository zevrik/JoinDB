import { indexName } from '../index/types'
import { conjuncts } from '../query/accessPaths'
import type { BoundExpr } from '../query/bindQuery'
import { compare } from '../query/sqlValues'
import type { ComparisonOp, Expr } from '../query/types'
import { FLIPPED, joinAnd, numberLiteral, splitAnd } from './exprTools'
import { formatQueryExpr } from './formatQuery'
import type { Rewrite, RuleContext } from './types'

/** Integer columns, where moving arithmetic across the comparison is exact. */
const INTEGER_TYPE = /^(TINY|SMALL|MEDIUM|BIG)?INT(EGER)?\b|^INT[248]\b|^(SMALL|BIG)?SERIAL\b/

type Unwrapped = { column: Expr; op: ComparisonOp; value: number | string | boolean }
type Indexed = { name: string; integer: boolean }

/**
 * An index is sorted on the column itself, so a condition on `col + 1` or `COALESCE(col, 0)`
 * cannot seek in it: every row must be computed and tested. Moving the arithmetic to the constant
 * side asks the same question of the bare column.
 */
export function unwrapIndexedColumn({ query, bound, schema, indexes }: RuleContext): Rewrite[] {
  const parts = splitAnd(query.where)
  const boundParts = conjuncts(bound.where)
  if (parts.length === 0 || parts.length !== boundParts.length) return []

  const indexed = (column: BoundExpr): Indexed | null => {
    if (column.kind !== 'column') return null
    const tableId = bound.sources[column.source]?.tableId
    const table = schema.tables.find((candidate) => candidate.id === tableId)
    const def = table?.columns.find((candidate) => candidate.id === column.columnId)
    const has = indexes.some((i) => i.tableId === tableId && i.columnId === column.columnId)
    if (!table || !def || !has) return null
    return { name: indexName(table.name, def.name), integer: INTEGER_TYPE.test(def.dataType) }
  }

  const notes: string[] = []
  const rewritten = parts.map((part, index) => {
    const boundPart = boundParts[index]
    if (part.kind !== 'compare' || boundPart?.kind !== 'compare' || part.op === '<>') return part
    const sides = [
      { side: part.left, boundSide: boundPart.left, other: part.right, op: part.op },
      { side: part.right, boundSide: boundPart.right, other: part.left, op: FLIPPED[part.op] },
    ]
    for (const { side, boundSide, other, op } of sides) {
      const found = unwrap(side, boundSide, other, op, indexed)
      if (!found) continue
      const replacement: Expr = {
        kind: 'compare',
        op: found.result.op,
        left: found.result.column,
        right: { kind: 'literal', value: found.result.value },
      }
      notes.push(
        `${formatQueryExpr(part, query)} hides the column from ${found.index}, so every row is computed and tested. ${formatQueryExpr(replacement, query)} asks the same and lets the index seek straight to the rows.`,
      )
      return replacement
    }
    return part
  })
  if (notes.length === 0) return []

  return [
    {
      rule: 'unwrap-indexed-column',
      title: 'Take the arithmetic off the indexed column',
      reason: notes.join(' '),
      query: { ...query, where: joinAnd(rewritten) },
      keep: null,
      algorithm: 'nested',
    },
  ]
}

function unwrap(
  side: Expr,
  boundSide: BoundExpr,
  other: Expr,
  op: ComparisonOp,
  indexed: (column: BoundExpr) => Indexed | null,
): { result: Unwrapped; index: string } | null {
  if (side.kind === 'function' && boundSide.kind === 'function' && side.name === 'COALESCE') {
    const [column, fallback] = side.args
    const [boundColumn] = boundSide.args
    const index = boundColumn ? indexed(boundColumn) : null
    if (side.args.length !== 2 || !column || !index || fallback?.kind !== 'literal') return null
    if (other.kind !== 'literal' || other.value === null || fallback.value === null) return null
    // Only when the fallback fails the test: then a NULL column fails it either way.
    if (compare(op, fallback.value, other.value) === true) return null
    return { result: { column, op, value: other.value }, index: index.name }
  }

  if (side.kind !== 'arithmetic' || boundSide.kind !== 'arithmetic') return null
  const target = numberLiteral(other)
  if (target === null || !Number.isInteger(target)) return null
  const pick = (columnFirst: boolean) => {
    const column = columnFirst ? side.left : side.right
    const boundColumn = columnFirst ? boundSide.left : boundSide.right
    const constant = numberLiteral(columnFirst ? side.right : side.left)
    const index = indexed(boundColumn)
    if (!index?.integer || constant === null || !Number.isInteger(constant)) return null
    return { column, constant, index: index.name }
  }

  for (const columnFirst of [true, false]) {
    const found = pick(columnFirst)
    if (!found) continue
    const { column, constant, index } = found
    switch (side.op) {
      case '+':
        return { result: { column, op, value: target - constant }, index }
      case '-':
        return columnFirst
          ? { result: { column, op, value: target + constant }, index }
          : { result: { column, op: FLIPPED[op], value: constant - target }, index }
      case '*':
        if (constant === 0) return null
        return {
          result: { column, op: constant < 0 ? FLIPPED[op] : op, value: target / constant },
          index,
        }
      default:
        return null
    }
  }
  return null
}
