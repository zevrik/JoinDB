import type { Value } from '../data/types'

export type ComparisonOp = '=' | '<>' | '<' | '<=' | '>' | '>='
export type ArithmeticOp = '+' | '-' | '*' | '/' | '%'
export type AggregateName = 'COUNT' | 'SUM' | 'AVG' | 'MIN' | 'MAX'

/**
 * An expression tree. `C` is how a column reference looks:
 * by name after parsing, by source and column id after binding.
 */
export type ExprOf<C> =
  | { kind: 'literal'; value: Value }
  | C
  | { kind: 'negate'; operand: ExprOf<C> }
  | { kind: 'not'; operand: ExprOf<C> }
  | { kind: 'and' | 'or'; left: ExprOf<C>; right: ExprOf<C> }
  | { kind: 'compare'; op: ComparisonOp; left: ExprOf<C>; right: ExprOf<C> }
  | { kind: 'arithmetic'; op: ArithmeticOp; left: ExprOf<C>; right: ExprOf<C> }
  | { kind: 'concat'; left: ExprOf<C>; right: ExprOf<C> }
  | { kind: 'like'; operand: ExprOf<C>; pattern: ExprOf<C>; negated: boolean }
  | { kind: 'isNull'; operand: ExprOf<C>; negated: boolean }
  | { kind: 'in'; operand: ExprOf<C>; list: ExprOf<C>[]; negated: boolean }
  /** `operand IN (SELECT …)`: `subquery` indexes the query's subqueries, which run once. */
  | { kind: 'inSubquery'; operand: ExprOf<C>; subquery: number; negated: boolean }
  | { kind: 'between'; operand: ExprOf<C>; low: ExprOf<C>; high: ExprOf<C>; negated: boolean }
  | { kind: 'function'; name: string; args: ExprOf<C>[] }
  | { kind: 'aggregate'; name: AggregateName; arg: ExprOf<C> | null; distinct: boolean }

export type NameRef = { kind: 'column'; table: string | null; name: string }
export type Expr = ExprOf<NameRef>

export type SelectItem =
  { kind: 'star'; table: string | null } | { kind: 'expr'; expr: Expr; alias: string | null }

export type JoinType = 'inner' | 'left' | 'cross'

export type FromItem = { table: string; alias: string | null; join: JoinType; on: Expr | null }

export type OrderItem = { expr: Expr; descending: boolean; nulls: 'first' | 'last' | null }

/** A parsed SELECT, still referring to tables and columns by name. */
export type SelectQuery = {
  distinct: boolean
  columns: SelectItem[]
  from: FromItem[]
  where: Expr | null
  groupBy: Expr[]
  having: Expr | null
  orderBy: OrderItem[]
  limit: number | null
  offset: number
  /** Uncorrelated subqueries used by `inSubquery` expressions, by index. */
  subqueries: SelectQuery[]
}

/**
 * Base-table row ids behind a row, one per FROM source in FROM order. -1 means "no row": the
 * missing side of a LEFT JOIN. Lets the UI highlight every table a combined row came from.
 */
export type SourceRows = readonly number[]

/**
 * One event of real execution. This is the contract between the engine and the UI: the theater
 * only draws what these steps say. Matches the roadmap's union, plus `rows` provenance.
 */
export type Step =
  /** Read row `rowId` of source `table` (its alias). Inner tables are re-read for every outer row. */
  | { type: 'scan'; node: string; table: string; rowId: number }
  /** A WHERE or HAVING test on row `rowId` of that node's input. */
  | { type: 'filter'; node: string; rowId: number; passed: boolean; rows: SourceRows }
  /**
   * A search of index `index` for `key` (a range's first bound); the rows it finds follow as scans.
   * In a hash join, `index` names the hash table and the rows it finds follow as matches.
   */
  | { type: 'probe'; node: string; index: string; key: Value }
  /** A join paired its `left`-th input row with row `right` of its table. `right` is -1 for a LEFT JOIN miss. */
  | { type: 'match'; node: string; left: number; right: number; rows: SourceRows }
  /** Result row `rowId` (final order) is ready. */
  | { type: 'emit'; node: string; rowId: number; rows: SourceRows }
  /** Hash join: row `rowId` of `table` was read and put in the hash table under `key`. */
  | { type: 'build'; node: string; table: string; rowId: number; key: Value }
  /**
   * Merge join: one input was sorted on its join key. `order` lists the first rows in sorted order
   * (outer input positions, or inner row ids) and `keys` their keys, for the merge view.
   */
  | {
      type: 'sort'
      node: string
      side: 'outer' | 'inner'
      count: number
      order: number[]
      keys: Value[]
    }

export type StepType = Step['type']

/**
 * How a join pairs rows. A nested loop reads the inner table again for every outer row; a hash join
 * reads it once into a hash table and looks each outer row up; a merge join sorts both sides on the
 * join key and walks them together. Hash and merge need an equality in ON.
 */
export type JoinAlgorithm = 'nested' | 'hash' | 'merge'

export type Cost = {
  /** Base-table rows read, counting every re-read by a nested loop. */
  rowsExamined: number
  /** Comparisons made by ON, WHERE, HAVING, sorting and index searches. */
  comparisons: number
  rowsEmitted: number
}

export type PlanNodeKind =
  | 'scan'
  | 'seek'
  | 'lookup'
  | 'join'
  | 'filter'
  | 'aggregate'
  | 'distinct'
  | 'sort'
  | 'limit'
  | 'project'
  | 'subquery'

/** One operator, listed in execution order. `inputs` are node ids, for drawing a tree later. */
export type PlanNode = {
  id: string
  kind: PlanNodeKind
  label: string
  detail: string | null
  inputs: string[]
  /** How a join node pairs rows. */
  algorithm?: JoinAlgorithm
}

/** Rows a plan node took in and passed on. A join's input is the inner rows it tested. */
export type NodeStats = { rowsIn: number; rowsOut: number }

export type QuerySource = { alias: string; table: string; tableId: string; columns: string[] }

export class QueryError extends Error {
  readonly line: number | null
  constructor(message: string, line: number | null = null) {
    super(message)
    this.name = 'QueryError'
    this.line = line
  }
}

/** The query is valid but would do more work than the run allows: the data is too big for it. */
export class WorkLimitError extends QueryError {
  readonly limit: number
  constructor(limit: number) {
    super(
      `This query needs more than ${limit.toLocaleString('en-US')} steps with nested loops. Lower the row counts in the Data tab, or add a more selective join.`,
    )
    this.name = 'WorkLimitError'
    this.limit = limit
  }
}
