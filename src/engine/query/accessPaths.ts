import type { Value } from '../data/types'
import {
  countInRange,
  toIndexKey,
  type IndexKey,
  type KeyRange,
  type SortedIndex,
} from '../index/sortedIndex'
import { walk, type BoundExpr, type BoundQuery } from './bindQuery'
import { evaluate, type EvalEnv, type SourceData } from './evaluate'
import type { ComparisonOp } from './types'

/** Conditions an index can answer, with the indexed column on the left. */
export type SeekOp = Exclude<ComparisonOp, '<>'> | 'between' | 'in'

/**
 * Reading a table through an index. A `seek` compares with constants; a `lookup` with values from
 * tables read earlier in the nested loop, so it searches again for every outer row.
 */
export type IndexAccess = {
  kind: 'seek' | 'lookup'
  index: SortedIndex
  /** The condition the index answers. It is taken out of WHERE or ON, not checked again. */
  condition: BoundExpr
  clause: 'where' | 'on'
  op: SeekOp
  operands: BoundExpr[]
}

export type AccessPath = { kind: 'scan' } | IndexAccess

export type AccessPlan = {
  /** How each FROM source is read, in FROM order. */
  paths: AccessPath[]
  /** What is left of WHERE once the indexes answer their part. */
  where: BoundExpr | null
  /** What is left of each source's ON. */
  on: (BoundExpr | null)[]
}

/** The index on a column of a FROM source, if the user made one. */
export type IndexLookup = (source: number, columnId: string) => SortedIndex | null

/** A search the index runs: a key range, and the value the step log shows for it. */
export type SeekRange = KeyRange & { probe: Value }

const SCAN: AccessPath = { kind: 'scan' }
/** Share of an index a range with a not-yet-known bound is assumed to cover. */
const RANGE_SELECTIVITY = 1 / 3

const FLIPPED: Record<Exclude<ComparisonOp, '<>'>, Exclude<ComparisonOp, '<>'>> = {
  '=': '=',
  '<': '>',
  '<=': '>=',
  '>': '<',
  '>=': '<=',
}

export function scanEverything(query: BoundQuery): AccessPlan {
  return {
    paths: query.sources.map(() => SCAN),
    where: query.where,
    on: query.sources.map((source) => source.on),
  }
}

/**
 * Picks, for each FROM source, a full scan or the index that should read the fewest rows. Row
 * estimates come from the index itself, like a database's statistics, and cost nothing.
 */
export function chooseAccessPaths(
  query: BoundQuery,
  data: readonly SourceData[],
  indexFor: IndexLookup,
  { lookups = true }: { lookups?: boolean } = {},
): AccessPlan {
  const plan = scanEverything(query)
  let whereParts = conjuncts(query.where)
  const env: EvalEnv = { data, countComparison: () => {} }

  query.sources.forEach((source, level) => {
    const onParts = conjuncts(source.on)
    // Taking a WHERE condition into a LEFT JOIN's inner table would drop its NULL-filled rows.
    const fromWhere = level === 0 || source.join !== 'left' ? whereParts : []
    const options = [
      ...fromWhere.map((condition) => ({ condition, clause: 'where' as const })),
      ...onParts.map((condition) => ({ condition, clause: 'on' as const })),
    ]

    let best: { access: IndexAccess; estimate: number } | null = null
    for (const { condition, clause } of options) {
      const access = matchCondition(condition, clause, level, indexFor)
      // A hash or merge join pairs rows itself; it reads its tables once, not per outer row.
      if (!access || (!lookups && access.kind === 'lookup')) continue
      const estimate = estimateRows(access, env, query.sources.length)
      if (estimate === null) continue
      if (!best || estimate < best.estimate) best = { access, estimate }
    }
    if (!best || best.estimate >= (data[level]?.rowCount ?? 0)) return

    const chosen = best.access
    plan.paths[level] = chosen
    if (chosen.clause === 'where') {
      whereParts = whereParts.filter((part) => part !== chosen.condition)
    } else {
      plan.on[level] = rebuild(
        onParts.filter((part) => part !== chosen.condition),
        source.on,
      )
    }
  })

  plan.where = rebuild(whereParts, query.where)
  return plan
}

/** `a AND b AND c` as [a, b, c]. */
export function conjuncts(expr: BoundExpr | null): BoundExpr[] {
  if (!expr) return []
  if (expr.kind === 'and') return [...conjuncts(expr.left), ...conjuncts(expr.right)]
  return [expr]
}

/** Joins the parts back with AND, in their original order; the original tree when nothing went. */
function rebuild(parts: BoundExpr[], original: BoundExpr | null): BoundExpr | null {
  if (parts.length === conjuncts(original).length) return original
  return parts.reduce<BoundExpr | null>(
    (tree, part) => (tree ? { kind: 'and', left: tree, right: part } : part),
    null,
  )
}

/** The sources an expression reads; -1 never appears. */
export function sourcesRead(expr: BoundExpr): Set<number> {
  const found = new Set<number>()
  walk(expr, (node) => {
    if (node.kind === 'column') found.add(node.source)
    return true
  })
  return found
}

/** True when `expr` only reads tables joined before `level`, so its value is known in the loop. */
function knownBefore(expr: BoundExpr, level: number): boolean {
  return [...sourcesRead(expr)].every((source) => source < level)
}

function indexedColumn(expr: BoundExpr, level: number, indexFor: IndexLookup): SortedIndex | null {
  if (expr.kind !== 'column' || expr.source !== level) return null
  const index = indexFor(level, expr.columnId)
  return index && index.kind !== 'mixed' ? index : null
}

/** Reads `condition` as "indexed column of this source <op> known values", if it is one. */
function matchCondition(
  condition: BoundExpr,
  clause: 'where' | 'on',
  level: number,
  indexFor: IndexLookup,
): IndexAccess | null {
  const access = (index: SortedIndex, op: SeekOp, operands: BoundExpr[]): IndexAccess | null => {
    if (!operands.every((operand) => knownBefore(operand, level))) return null
    const lookup = operands.some((operand) => sourcesRead(operand).size > 0)
    return { kind: lookup ? 'lookup' : 'seek', index, condition, clause, op, operands }
  }

  switch (condition.kind) {
    case 'compare': {
      if (condition.op === '<>') return null
      const leftIndex = indexedColumn(condition.left, level, indexFor)
      if (leftIndex) return access(leftIndex, condition.op, [condition.right])
      const rightIndex = indexedColumn(condition.right, level, indexFor)
      if (rightIndex) return access(rightIndex, FLIPPED[condition.op], [condition.left])
      return null
    }
    case 'between': {
      const index = condition.negated ? null : indexedColumn(condition.operand, level, indexFor)
      return index ? access(index, 'between', [condition.low, condition.high]) : null
    }
    case 'in': {
      const index = condition.negated ? null : indexedColumn(condition.operand, level, indexFor)
      return index ? access(index, 'in', condition.list) : null
    }
    default:
      return null
  }
}

/** Rows the index should return per search; null when it cannot answer the condition. */
function estimateRows(access: IndexAccess, env: EvalEnv, sourceCount: number): number | null {
  const { index } = access
  if (access.kind === 'lookup') {
    if (access.op !== '=') return index.keys.length * RANGE_SELECTIVITY
    return index.keys.length / Math.max(1, index.distinctKeys)
  }
  const noRow = { tuple: Array.from({ length: sourceCount }, () => -1) }
  const values = access.operands.map((operand) => evaluate(operand, noRow, env))
  const ranges = keyRanges(index, access.op, values)
  if (ranges === 'unusable') return null
  return ranges.reduce((total, range) => total + countInRange(index, range), 0)
}

/**
 * The key ranges that hold exactly the rows where "column <op> values" is true. `unusable` when
 * the index order cannot tell, for example a number compared with a text column.
 */
export function keyRanges(
  index: SortedIndex,
  op: SeekOp,
  values: readonly Value[],
): SeekRange[] | 'unusable' {
  const keys = values.map((value) => toIndexKey(index.kind, value))
  if (keys.includes('unusable')) return 'unusable'
  const first = values[0] ?? null
  const key = (at: number): IndexKey | null => {
    const found = keys[at]
    return found === undefined || found === 'none' || found === 'unusable' ? null : found
  }

  if (op === 'in') {
    const seen = new Map<IndexKey, Value>()
    keys.forEach((_, at) => {
      const found = key(at)
      if (found !== null && !seen.has(found)) seen.set(found, values[at] ?? null)
    })
    return [...seen.entries()]
      .sort(([a], [b]) =>
        typeof a !== typeof b ? (typeof a === 'number' ? -1 : 1) : a < b ? -1 : 1,
      )
      .map(([found, probe]) => ({
        lower: { key: found, inclusive: true },
        upper: { key: found, inclusive: true },
        probe,
      }))
  }

  const low = key(0)
  if (low === null) return []
  switch (op) {
    case '=':
      return [
        {
          lower: { key: low, inclusive: true },
          upper: { key: low, inclusive: true },
          probe: first,
        },
      ]
    case '<':
      return [{ lower: null, upper: { key: low, inclusive: false }, probe: first }]
    case '<=':
      return [{ lower: null, upper: { key: low, inclusive: true }, probe: first }]
    case '>':
      return [{ lower: { key: low, inclusive: false }, upper: null, probe: first }]
    case '>=':
      return [{ lower: { key: low, inclusive: true }, upper: null, probe: first }]
    case 'between': {
      const high = key(1)
      if (high === null) return []
      return [
        {
          lower: { key: low, inclusive: true },
          upper: { key: high, inclusive: true },
          probe: first,
        },
      ]
    }
  }
}
