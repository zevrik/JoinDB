import type { Value } from '../data/types'
import { valueKey } from '../data/valueKey'
import { seekRange } from '../index/sortedIndex'
import { keyRanges, scanEverything, type AccessPlan, type IndexAccess } from './accessPaths'
import { walk, type BoundExpr, type BoundQuery } from './bindQuery'
import { aggregate, evaluate, type EvalEnv, type EvalRow, type SourceData } from './evaluate'
import { buildPlan } from './plan'
import { sortCompare, toTruth } from './sqlValues'
import {
  QueryError,
  type Cost,
  type NodeStats,
  type PlanNode,
  type QuerySource,
  type SourceRows,
  type Step,
} from './types'

export type ExecuteOptions = {
  /** Steps kept for playback. Execution goes on past it; the counters still count everything. */
  maxRecordedSteps?: number
  /** Rows examined plus comparisons before giving up, so a huge nested loop cannot hang the worker. */
  maxWork?: number
  /** How each table is read. Without it every table is scanned in full. */
  access?: AccessPlan
}

export type QueryRun = {
  columns: string[]
  rows: Value[][]
  /** The first steps of execution, in order, for playback. */
  steps: Step[]
  /** The counters right after each recorded step. */
  costs: Cost[]
  /** Every step taken, recorded or not. */
  totalSteps: number
  /** True when more steps ran than were recorded. */
  truncated: boolean
  cost: Cost
  plan: PlanNode[]
  /** Rows into and out of each plan node over the whole run, by node id. */
  nodeStats: Record<string, NodeStats>
  /** Names of the indexes the plan reads through. */
  usedIndexes: string[]
  sources: QuerySource[]
}

export const DEFAULT_MAX_RECORDED_STEPS = 5000
export const DEFAULT_MAX_WORK = 20_000_000

/** LIMIT reached in a pipelined query: unwinds the nested loops early, as a real engine stops. */
const STOP = Symbol('stop')

type ResultRow = { values: Value[]; rows: SourceRows; context: EvalRow }

/**
 * Runs a bound query with nested-loop joins, in SQL's logical order: FROM and JOIN … ON, WHERE,
 * GROUP BY, HAVING, SELECT, DISTINCT, ORDER BY, LIMIT. Every step is logged from real execution.
 */
export function executeQuery(
  query: BoundQuery,
  data: readonly SourceData[],
  options: ExecuteOptions = {},
): QueryRun {
  return new Execution(query, data, options).run()
}

class Execution {
  private readonly query: BoundQuery
  private readonly data: readonly SourceData[]
  private readonly access: AccessPlan
  private readonly plan: PlanNode[]
  private readonly stats: Record<string, NodeStats> = {}
  private readonly maxRecorded: number
  private readonly maxWork: number
  private readonly cost: Cost = { rowsExamined: 0, comparisons: 0, rowsEmitted: 0 }
  private readonly steps: Step[] = []
  private readonly costs: Cost[] = []
  private totalSteps = 0
  private readonly env: EvalEnv
  /** True when rows can stream straight to the result: no grouping and no sorting. */
  private readonly pipelined: boolean
  private readonly results: ResultRow[] = []
  private readonly groups = new Map<string, number[][]>()
  private readonly seen = new Set<string>()
  private skipped = 0
  private filterInputs = 0

  constructor(query: BoundQuery, data: readonly SourceData[], options: ExecuteOptions) {
    this.query = query
    this.data = data
    this.access = options.access ?? scanEverything(query)
    this.plan = buildPlan(query, data, this.access)
    for (const node of this.plan) this.stats[node.id] = { rowsIn: 0, rowsOut: 0 }
    this.maxRecorded = options.maxRecordedSteps ?? DEFAULT_MAX_RECORDED_STEPS
    this.maxWork = options.maxWork ?? DEFAULT_MAX_WORK
    this.pipelined = !query.aggregated && query.orderBy.length === 0
    this.env = {
      data,
      countComparison: () => {
        this.cost.comparisons += 1
        this.checkWork()
      },
    }
  }

  run(): QueryRun {
    try {
      this.joinFrom(
        0,
        Array.from({ length: this.query.sources.length }, () => -1),
        [],
      )
    } catch (error) {
      if (error !== STOP) throw error
    }

    let rows = this.pipelined ? this.results : this.finish()
    if (!this.pipelined) {
      const before = rows.length
      rows = rows.slice(
        this.query.offset,
        this.query.limit === null ? undefined : this.query.offset + this.query.limit,
      )
      this.count('limit', 'rowsIn', before)
      this.count('limit', 'rowsOut', rows.length)
      rows.forEach((row, index) => this.emit(row, index))
    }

    return {
      columns: this.query.outputs.map((output) => output.name),
      rows: rows.map((row) => row.values),
      steps: this.steps,
      costs: this.costs,
      totalSteps: this.totalSteps,
      truncated: this.totalSteps > this.steps.length,
      cost: { ...this.cost },
      plan: this.plan,
      nodeStats: this.stats,
      usedIndexes: this.access.paths.flatMap((path) =>
        path.kind === 'scan' ? [] : [path.index.name],
      ),
      sources: this.query.sources.map(({ alias, table, tableId, columns }) => ({
        alias,
        table,
        tableId,
        columns,
      })),
    }
  }

  private checkWork(): void {
    if (this.cost.rowsExamined + this.cost.comparisons > this.maxWork) {
      throw new QueryError(
        `This query needs more than ${this.maxWork.toLocaleString('en-US')} steps with nested loops. Lower the row counts in the Data tab, or add a more selective join.`,
      )
    }
  }

  private count(node: string, field: keyof NodeStats, amount = 1): void {
    const stats = this.stats[node]
    if (stats) stats[field] += amount
  }

  /** Records a step for playback while there is room; always counts it. */
  private record(build: () => Step): void {
    this.totalSteps += 1
    if (this.steps.length >= this.maxRecorded) return
    this.steps.push(build())
    this.costs.push({ ...this.cost })
  }

  /** Nested loops over the FROM sources, left to right. Inner tables are re-read per outer row. */
  private joinFrom(level: number, tuple: number[], leftCounts: number[]): void {
    const { sources } = this.query
    if (level === sources.length) {
      this.accept(tuple)
      return
    }
    const source = sources[level]
    if (!source) return
    const node = level === 0 ? 'scan:0' : `join:${level}`
    const on = this.access.on[level] ?? null
    const left = leftCounts[level] ?? 0
    leftCounts[level] = left + 1
    let matched = false

    const visit = (rowId: number, recheck: BoundExpr | null) => {
      this.cost.rowsExamined += 1
      this.checkWork()
      this.count(`scan:${level}`, 'rowsIn')
      this.record(() => ({ type: 'scan', node: `scan:${level}`, table: source.alias, rowId }))
      tuple[level] = rowId
      if (recheck && toTruth(evaluate(recheck, { tuple }, this.env)) !== true) return
      this.count(`scan:${level}`, 'rowsOut')
      if (level > 0) {
        this.count(node, 'rowsIn')
        if (on !== null && toTruth(evaluate(on, { tuple }, this.env)) !== true) return
        matched = true
        this.count(node, 'rowsOut')
        this.record(() => ({ type: 'match', node, left, right: rowId, rows: [...tuple] }))
      }
      this.joinFrom(level + 1, tuple, leftCounts)
    }

    const path = this.access.paths[level]
    if (path && path.kind !== 'scan') {
      const found = this.seek(level, path, tuple)
      if (found) for (const rowId of found) visit(rowId, null)
      else this.forEachRow(level, (rowId) => visit(rowId, path.condition))
    } else {
      this.forEachRow(level, (rowId) => visit(rowId, null))
    }

    tuple[level] = -1
    if (level > 0 && !matched && source.join === 'left') {
      this.count(node, 'rowsOut')
      this.record(() => ({ type: 'match', node, left, right: -1, rows: [...tuple] }))
      this.joinFrom(level + 1, tuple, leftCounts)
    }
  }

  private forEachRow(level: number, visit: (rowId: number) => void): void {
    const rowCount = this.data[level]?.rowCount ?? 0
    for (let rowId = 0; rowId < rowCount; rowId += 1) visit(rowId)
  }

  /**
   * Searches the index for the rows that satisfy its condition, logging one probe per search.
   * Null when the index order cannot answer for these values, so every row must be checked.
   */
  private seek(level: number, path: IndexAccess, tuple: readonly number[]): number[] | null {
    const values = path.operands.map((operand) => evaluate(operand, { tuple }, this.env))
    const ranges = keyRanges(path.index, path.op, values)
    if (ranges === 'unusable') return null
    const found: number[] = []
    for (const range of ranges) {
      this.record(() => ({
        type: 'probe',
        node: `scan:${level}`,
        index: path.index.name,
        key: range.probe,
      }))
      for (const rowId of seekRange(path.index, range, this.env.countComparison)) found.push(rowId)
    }
    return found
  }

  /** A full row out of the joins: WHERE, then straight to the result, or into a group. */
  private accept(tuple: readonly number[]): void {
    const { where } = this.access
    const rowId = this.filterInputs++
    if (where) {
      const passed = toTruth(evaluate(where, { tuple }, this.env)) === true
      this.count('filter:where', 'rowsIn')
      this.record(() => ({ type: 'filter', node: 'filter:where', rowId, passed, rows: [...tuple] }))
      if (!passed) return
      this.count('filter:where', 'rowsOut')
    }

    if (this.query.aggregated) {
      this.count('aggregate', 'rowsIn')
      const key = this.query.groupBy
        .map((expr) => valueKey(evaluate(expr, { tuple }, this.env)))
        .join('\u0001')
      const group = this.groups.get(key)
      if (group) group.push([...tuple])
      else this.groups.set(key, [[...tuple]])
      return
    }

    const context: EvalRow = { tuple: [...tuple] }
    const row = this.project(context, context.tuple)
    if (!row) return
    if (!this.pipelined) {
      this.results.push(row)
      return
    }
    this.count('limit', 'rowsIn')
    if (this.skipped < this.query.offset) {
      this.skipped += 1
      return
    }
    this.count('limit', 'rowsOut')
    this.results.push(row)
    this.emit(row, this.results.length - 1)
    if (this.query.limit !== null && this.results.length >= this.query.limit) throw STOP
  }

  /** Computes the SELECT list; null when DISTINCT has already produced the same values. */
  private project(context: EvalRow, rows: SourceRows): ResultRow | null {
    const values = this.query.outputs.map((output) => evaluate(output.expr, context, this.env))
    if (this.query.distinct) {
      this.count('distinct', 'rowsIn')
      const key = values.map(valueKey).join('\u0001')
      if (this.seen.has(key)) return null
      this.seen.add(key)
      this.count('distinct', 'rowsOut')
    }
    return { values, rows, context: { ...context, outputs: values } }
  }

  private emit(row: ResultRow, rowId: number): void {
    this.cost.rowsEmitted += 1
    this.count('project', 'rowsIn')
    this.count('project', 'rowsOut')
    this.record(() => ({ type: 'emit', node: 'project', rowId, rows: row.rows }))
  }

  /** The blocking part: grouping, HAVING, then sorting. */
  private finish(): ResultRow[] {
    let rows = this.results
    if (this.query.aggregated) rows = this.aggregateGroups()
    if (this.query.orderBy.length > 0) {
      this.count('sort', 'rowsIn', rows.length)
      rows = this.sort(rows)
      this.count('sort', 'rowsOut', rows.length)
    }
    return rows
  }

  private aggregateGroups(): ResultRow[] {
    const { groupBy, having } = this.query
    // Without GROUP BY, an aggregate query has exactly one group, even over zero rows.
    if (groupBy.length === 0 && this.groups.size === 0) this.groups.set('', [])
    const aggregates = collectAggregates(this.query)
    const rows: ResultRow[] = []
    let groupIndex = 0

    for (const tuples of this.groups.values()) {
      const values = new Map<BoundExpr, Value>()
      for (const node of aggregates) {
        if (node.kind === 'aggregate') values.set(node, aggregate(node, tuples, this.env))
      }
      const representative = tuples[0] ?? this.query.sources.map(() => -1)
      const context: EvalRow = { tuple: representative, aggregates: values }
      const rowId = groupIndex++
      this.count('aggregate', 'rowsOut')
      if (having) {
        const passed = toTruth(evaluate(having, context, this.env)) === true
        this.count('filter:having', 'rowsIn')
        this.record(() => ({ type: 'filter', node: 'filter:having', rowId, passed, rows: [] }))
        if (!passed) continue
        this.count('filter:having', 'rowsOut')
      }
      const row = this.project(context, [])
      if (row) rows.push(row)
    }
    return rows
  }

  private sort(rows: ResultRow[]): ResultRow[] {
    const keyed = rows.map((row) => ({
      row,
      keys: this.query.orderBy.map((item) => evaluate(item.expr, row.context, this.env)),
    }))
    keyed.sort((a, b) => {
      for (const [index, item] of this.query.orderBy.entries()) {
        this.env.countComparison()
        const x = a.keys[index] ?? null
        const y = b.keys[index] ?? null
        if (x === null || y === null) {
          if (x === y) continue
          // NULLs sort first ascending (SQLite's default) unless NULLS FIRST/LAST says otherwise.
          const nullsFirst = item.nulls === null ? !item.descending : item.nulls === 'first'
          return (x === null) === nullsFirst ? -1 : 1
        }
        const order = sortCompare(x, y)
        if (order !== 0) return item.descending ? -order : order
      }
      return 0
    })
    return keyed.map(({ row }) => row)
  }
}

/** Every aggregate the output, HAVING and ORDER BY need, by node. */
function collectAggregates(query: BoundQuery): BoundExpr[] {
  const found: BoundExpr[] = []
  const visit = (expr: BoundExpr) =>
    walk(expr, (node) => {
      if (node.kind === 'aggregate') found.push(node)
      return node.kind !== 'aggregate'
    })
  query.outputs.forEach((output) => visit(output.expr))
  if (query.having) visit(query.having)
  query.orderBy.forEach((item) => visit(item.expr))
  return found
}
