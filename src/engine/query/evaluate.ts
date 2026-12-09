import type { Value } from '../data/types'
import type { BoundExpr } from './bindQuery'
import {
  arithmetic,
  compare,
  compareNonNull,
  like,
  sortCompare,
  toNumeric,
  toText,
  toTruth,
  type Truth,
} from './sqlValues'

/** Column data for one FROM source: one array per column id. */
export type SourceData = { rowCount: number; columns: Record<string, Value[]> }

/** The data a query reads: its FROM sources, and its subqueries' own data. */
export type QueryData = { sources: SourceData[]; subqueries: QueryData[] }

export type EvalRow = {
  /** Base-table row id per source; -1 for the missing side of a LEFT JOIN. */
  tuple: readonly number[]
  /** Aggregate values of the current group, by aggregate node. */
  aggregates?: ReadonlyMap<BoundExpr, Value>
  /** Result values, for ORDER BY by name or position. */
  outputs?: readonly Value[]
}

export type EvalEnv = {
  data: readonly SourceData[]
  /** Called once per comparison, so the cost counters reflect real work. */
  countComparison: () => void
  /** The values each subquery returned, by index. */
  subqueryValues?: readonly (readonly Value[])[]
}

export function evaluate(expr: BoundExpr, row: EvalRow, env: EvalEnv): Value {
  const run = (inner: BoundExpr) => evaluate(inner, row, env)
  const truth = (inner: BoundExpr) => toTruth(run(inner))

  switch (expr.kind) {
    case 'literal':
      return expr.value
    case 'column': {
      const rowId = row.tuple[expr.source] ?? -1
      if (rowId < 0) return null
      return env.data[expr.source]?.columns[expr.columnId]?.[rowId] ?? null
    }
    case 'output':
      return row.outputs?.[expr.index] ?? null
    case 'negate': {
      const value = toNumeric(run(expr.operand))
      return value === null ? null : -value
    }
    case 'not': {
      const value = truth(expr.operand)
      return value === null ? null : !value
    }
    case 'and': {
      // Short-circuits like a real engine: FALSE AND anything is FALSE without looking further.
      const left = truth(expr.left)
      if (left === false) return false
      const right = truth(expr.right)
      if (right === false) return false
      return left === null || right === null ? null : true
    }
    case 'or': {
      const left = truth(expr.left)
      if (left === true) return true
      const right = truth(expr.right)
      if (right === true) return true
      return left === null || right === null ? null : false
    }
    case 'compare':
      env.countComparison()
      return compare(expr.op, run(expr.left), run(expr.right))
    case 'arithmetic':
      return arithmetic(expr.op, run(expr.left), run(expr.right))
    case 'concat': {
      const left = toText(run(expr.left))
      const right = toText(run(expr.right))
      return left === null || right === null ? null : left + right
    }
    case 'like': {
      env.countComparison()
      const text = toText(run(expr.operand))
      const pattern = toText(run(expr.pattern))
      if (text === null || pattern === null) return null
      return like(text, pattern) !== expr.negated
    }
    case 'isNull':
      env.countComparison()
      return (run(expr.operand) === null) !== expr.negated
    case 'in':
      return evaluateIn(expr.negated, run(expr.operand), expr.list, run, env)
    case 'inSubquery':
      // The subquery's rows are an IN list, checked one value at a time like a written list.
      return evaluateIn(
        expr.negated,
        run(expr.operand),
        env.subqueryValues?.[expr.subquery] ?? [],
        (value) => value,
        env,
      )
    case 'between': {
      const value = run(expr.operand)
      env.countComparison()
      env.countComparison()
      const inside = and3(compare('>=', value, run(expr.low)), compare('<=', value, run(expr.high)))
      return inside === null ? null : inside !== expr.negated
    }
    case 'function':
      return applyFunction(expr.name, expr.args.map(run), env)
    case 'aggregate':
      return row.aggregates?.get(expr) ?? null
  }
}

function and3(a: Truth, b: Truth): Truth {
  if (a === false || b === false) return false
  return a === null || b === null ? null : true
}

/** IN over a list; items are evaluated one at a time, stopping at the first match. */
function evaluateIn<T>(
  negated: boolean,
  value: Value,
  items: readonly T[],
  valueOf: (item: T) => Value,
  env: EvalEnv,
): Value {
  if (value === null) return null
  let sawNull = false
  for (const item of items) {
    env.countComparison()
    const candidate = valueOf(item)
    if (candidate === null) sawNull = true
    else if (compareNonNull(value, candidate) === 0) return !negated
  }
  return sawNull ? null : negated
}

function applyFunction(name: string, args: Value[], env: EvalEnv): Value {
  const [first = null, second = null] = args
  switch (name) {
    case 'LOWER':
      return toText(first)?.toLowerCase() ?? null
    case 'UPPER':
      return toText(first)?.toUpperCase() ?? null
    case 'LENGTH': {
      const text = toText(first)
      return text === null ? null : [...text].length
    }
    case 'ABS': {
      const value = toNumeric(first)
      return value === null ? null : Math.abs(value)
    }
    case 'ROUND': {
      const value = toNumeric(first)
      if (value === null) return null
      const scale = 10 ** Math.trunc(toNumeric(second) ?? 0)
      // Half away from zero, as SQLite rounds.
      return (Math.sign(value) * Math.round(Math.abs(value) * scale)) / scale
    }
    case 'COALESCE':
      return args.find((value) => value !== null) ?? null
    case 'NULLIF':
      env.countComparison()
      return first !== null && second !== null && compareNonNull(first, second) === 0 ? null : first
    default:
      return null
  }
}

/** Folds the rows of one group into an aggregate's value. */
export function aggregate(
  expr: Extract<BoundExpr, { kind: 'aggregate' }>,
  tuples: readonly (readonly number[])[],
  env: EvalEnv,
): Value {
  if (expr.arg === null) return tuples.length
  const arg = expr.arg
  let values = tuples.map((tuple) => evaluate(arg, { tuple }, env)).filter((v) => v !== null)
  if (expr.distinct) values = [...new Set(values)]

  switch (expr.name) {
    case 'COUNT':
      return values.length
    case 'SUM':
    case 'AVG': {
      if (values.length === 0) return null
      const total = values.reduce<number>((sum, value) => sum + (toNumeric(value) ?? 0), 0)
      return expr.name === 'SUM' ? total : total / values.length
    }
    case 'MIN':
    case 'MAX': {
      const sign = expr.name === 'MIN' ? -1 : 1
      let best: Value = null
      for (const value of values) {
        if (best === null || sortCompare(value, best) * sign > 0) best = value
      }
      return best
    }
  }
}
