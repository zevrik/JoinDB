import type { Value } from '../data/types'
import { valueKey } from '../data/valueKey'
import { seekRange } from '../index/sortedIndex'
import { keyRanges, scanEverything, type AccessPlan, type IndexAccess } from './accessPaths'
import { formatBound, walk, type BoundExpr, type BoundQuery } from './bindQuery'
import {
  aggregate,
  evaluate,
  type EvalEnv,
  type EvalRow,
  type QueryData,
  type SourceData,
} from './evaluate'
import {
  compareJoinKeys,
  joinKey,
  planJoins,
  type EquiJoin,
  type JoinKey,
  type JoinStrategy,
} from './joinKeys'
import { buildPlan } from './plan'
import { sortCompare, toTruth } from './sqlValues'
import {
  WorkLimitError,
  type Cost,
  type JoinAlgorithm,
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
  /** How joins pair rows. Joins with no equality in ON stay nested loops. */
  joinAlgorithm?: JoinAlgorithm
  /** Data for the query's subqueries, by index. They are read with full scans. */
  subqueries?: readonly QueryData[]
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
/** Rows of a sorted merge-join input kept in its `sort` step, for the merge view. */
const SORT_PREVIEW = 40

/** LIMIT reached in a pipelined query: unwinds the nested loops early, as a real engine stops. */
const STOP = Symbol('stop')

type ResultRow = { values: Value[]; rows: SourceRows; context: EvalRow }

/** A table's rows in a hash table, by join key. */
type HashTable = { name: string; buckets: Map<JoinKey, number[]> }

/** A row a table offers a join: `recheck` is a condition an index could not answer for it. */
type Candidate = { rowId: number; recheck: BoundExpr | null }

/**
 * Runs a bound query in SQL's logical order: FROM and JOIN … ON, WHERE, GROUP BY, HAVING, SELECT,
 * DISTINCT, ORDER BY, LIMIT. Joins run as nested loops, hash joins or merge joins. Every step is
 * logged from real execution.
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
  private readonly joins: JoinStrategy[]
  private readonly plan: PlanNode[]
  private readonly stats: Record<string, NodeStats> = {}
  private readonly maxRecorded: number
  private readonly maxWork: number
  private readonly joinAlgorithm: JoinAlgorithm
  private readonly subqueryData: readonly QueryData[]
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
  /** The row id each source contributes to the row being built; -1 for none yet. */
  private readonly tuple: number[]
  /** Outer rows that have reached each join so far, numbering them for `match` steps. */
  private readonly arrivals: number[]

  constructor(query: BoundQuery, data: readonly SourceData[], options: ExecuteOptions) {
    this.query = query
    this.data = data
    this.access = options.access ?? scanEverything(query)
    this.joins = planJoins(query, this.access, options.joinAlgorithm ?? 'nested')
    this.plan = buildPlan(query, data, this.access, this.joins)
    this.tuple = query.sources.map(() => -1)
    this.arrivals = query.sources.map(() => 0)
    for (const node of this.plan) this.stats[node.id] = { rowsIn: 0, rowsOut: 0 }
    this.maxRecorded = options.maxRecordedSteps ?? DEFAULT_MAX_RECORDED_STEPS
    this.maxWork = options.maxWork ?? DEFAULT_MAX_WORK
    this.joinAlgorithm = options.joinAlgorithm ?? 'nested'
    this.subqueryData = options.subqueries ?? []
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
    this.runSubqueries()
    try {
      this.produce(this.query.sources.length, () => this.accept(this.tuple))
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

  /** Each subquery runs once, before the main query; its rows become an IN list. */
  private runSubqueries(): void {
    this.env.subqueryValues = this.query.subqueries.map((subquery, index) => {
      const data = this.subqueryData[index] ?? { sources: [], subqueries: [] }
      const spent = this.cost.rowsExamined + this.cost.comparisons
      let run: QueryRun
      try {
        run = executeQuery(subquery, data.sources, {
          maxRecordedSteps: 0,
          maxWork: Math.max(0, this.maxWork - spent),
          joinAlgorithm: this.joinAlgorithm,
          subqueries: data.subqueries,
        })
      } catch (error) {
        if (error instanceof WorkLimitError) throw new WorkLimitError(this.maxWork)
        throw error
      }
      this.cost.rowsExamined += run.cost.rowsExamined
      this.cost.comparisons += run.cost.comparisons
      this.count(`subquery:${index}`, 'rowsIn', run.cost.rowsExamined)
      this.count(`subquery:${index}`, 'rowsOut', run.rows.length)
      return run.rows.map((row) => row[0] ?? null)
    })
  }

  private checkWork(): void {
    if (this.cost.rowsExamined + this.cost.comparisons > this.maxWork) {
      throw new WorkLimitError(this.maxWork)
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

  /**
   * Builds every combination of the first `count` sources that their joins let through, and hands
   * each to `sink` in `this.tuple`. The joins nest left to right: the last one is the outermost
   * call, and pulls its outer rows from the joins before it.
   */
  private produce(count: number, sink: () => void): void {
    if (count === 0) {
      sink()
      return
    }
    const level = count - 1
    const { algorithm, key } = this.joins[level] ?? { algorithm: 'nested', key: null }
    if (algorithm === 'hash' && key) {
      // The hash table is built first, from one pass over the joined table.
      const table = this.buildHash(level, key)
      this.produce(level, () => this.probeHash(level, key, table, sink))
    } else if (algorithm === 'merge' && key) {
      this.mergeJoin(level, key, sink)
    } else {
      this.produce(level, () => this.nestedLoop(level, sink))
    }
  }

  /** Reads the source at `level` for the current outer row; inner tables are re-read every time. */
  private nestedLoop(level: number, sink: () => void): void {
    const source = this.query.sources[level]
    if (!source) return
    const { tuple } = this
    const node = level === 0 ? 'scan:0' : `join:${level}`
    const on = this.access.on[level] ?? null
    const left = this.arrival(level)
    let matched = false

    const visit = (rowId: number, recheck: BoundExpr | null) => {
      if (!this.read(level, rowId, recheck, 'scan')) return
      if (level > 0) {
        this.count(node, 'rowsIn')
        if (on !== null && toTruth(evaluate(on, { tuple }, this.env)) !== true) return
        matched = true
        this.count(node, 'rowsOut')
        this.record(() => ({ type: 'match', node, left, right: rowId, rows: [...tuple] }))
      }
      sink()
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
    if (level > 0 && !matched && source.join === 'left') this.keepUnmatched(level, left, sink)
  }

  private arrival(level: number): number {
    const left = this.arrivals[level] ?? 0
    this.arrivals[level] = left + 1
    return left
  }

  /**
   * Reads one row of a source into the tuple, logging it as a scan or a hash-table insert. False
   * when an index's leftover condition rejects it.
   */
  private read(
    level: number,
    rowId: number,
    recheck: BoundExpr | null,
    as: 'scan' | 'build',
    key: () => Value = () => null,
  ): boolean {
    const source = this.query.sources[level]
    const node = `scan:${level}`
    this.cost.rowsExamined += 1
    this.checkWork()
    this.count(node, 'rowsIn')
    this.tuple[level] = rowId
    const table = source?.alias ?? ''
    if (as === 'scan') this.record(() => ({ type: 'scan', node, table, rowId }))
    else {
      const value = key()
      this.record(() => ({ type: 'build', node, table, rowId, key: value }))
    }
    if (recheck && toTruth(evaluate(recheck, { tuple: this.tuple }, this.env)) !== true)
      return false
    this.count(node, 'rowsOut')
    return true
  }

  /** A LEFT JOIN's outer row that found no match goes on with NULLs for the joined table. */
  private keepUnmatched(level: number, left: number, sink: () => void): void {
    const node = `join:${level}`
    this.tuple[level] = -1
    this.count(node, 'rowsOut')
    this.record(() => ({ type: 'match', node, left, right: -1, rows: [...this.tuple] }))
    sink()
  }

  /** The rows a hash or merge join reads from its table: all of them, or what a seek finds. */
  private candidates(level: number): Candidate[] {
    const path = this.access.paths[level]
    if (path && path.kind === 'seek') {
      const found = this.seek(level, path, this.tuple)
      if (found) return found.map((rowId) => ({ rowId, recheck: null }))
      return this.allRows(level).map(({ rowId }) => ({ rowId, recheck: path.condition }))
    }
    return this.allRows(level)
  }

  private allRows(level: number): Candidate[] {
    const rowCount = this.data[level]?.rowCount ?? 0
    return Array.from({ length: rowCount }, (_, rowId) => ({ rowId, recheck: null }))
  }

  private keyOf(expr: BoundExpr): Value {
    return evaluate(expr, { tuple: this.tuple }, this.env)
  }

  /** One pass over the joined table, filing each row under its join key. */
  private buildHash(level: number, key: EquiJoin): HashTable {
    const buckets = new Map<JoinKey, number[]>()
    for (const { rowId, recheck } of this.candidates(level)) {
      let value: Value = null
      const kept = this.read(level, rowId, recheck, 'build', () => {
        value = this.keyOf(key.inner)
        return value
      })
      const found = joinKey(value)
      if (!kept || found === null) continue
      const bucket = buckets.get(found)
      if (bucket) bucket.push(rowId)
      else buckets.set(found, [rowId])
    }
    this.tuple[level] = -1
    return { name: `hash(${formatBound(key.inner, this.query)})`, buckets }
  }

  /** Looks the outer row's key up in the hash table and checks ON on the rows filed there. */
  private probeHash(level: number, key: EquiJoin, table: HashTable, sink: () => void): void {
    const node = `join:${level}`
    const on = this.access.on[level] ?? null
    const left = this.arrival(level)
    const value = this.keyOf(key.outer)
    this.record(() => ({ type: 'probe', node, index: table.name, key: value }))
    const found = joinKey(value)
    let matched = false
    for (const rowId of found === null ? [] : (table.buckets.get(found) ?? [])) {
      matched = this.pair(level, left, rowId, on, sink) || matched
    }
    this.tuple[level] = -1
    if (!matched && this.query.sources[level]?.join === 'left') {
      this.keepUnmatched(level, left, sink)
    }
  }

  /** Tests ON for the outer row with one row of the joined table; true when they match. */
  private pair(
    level: number,
    left: number,
    rowId: number,
    on: BoundExpr | null,
    sink: () => void,
  ): boolean {
    const node = `join:${level}`
    const { tuple } = this
    tuple[level] = rowId
    this.count(node, 'rowsIn')
    if (on !== null && toTruth(evaluate(on, { tuple }, this.env)) !== true) return false
    this.count(node, 'rowsOut')
    this.record(() => ({ type: 'match', node, left, right: rowId, rows: [...tuple] }))
    sink()
    return true
  }

  /**
   * Sorts the outer rows and the joined table on the join key, then walks both in step: each key
   * is compared once against the other side instead of against every row.
   */
  private mergeJoin(level: number, key: EquiJoin, sink: () => void): void {
    const node = `join:${level}`
    const on = this.access.on[level] ?? null
    const isLeft = this.query.sources[level]?.join === 'left'

    const inner: { rowId: number; key: JoinKey | null }[] = []
    for (const { rowId, recheck } of this.candidates(level)) {
      if (this.read(level, rowId, recheck, 'scan')) {
        inner.push({ rowId, key: joinKey(this.keyOf(key.inner)) })
      }
    }
    this.tuple[level] = -1

    const outer: { tuple: number[]; left: number; key: JoinKey | null }[] = []
    this.produce(level, () => {
      const value = joinKey(this.keyOf(key.outer))
      outer.push({ tuple: [...this.tuple], left: this.arrival(level), key: value })
    })

    const compareKeys = (a: JoinKey | null, b: JoinKey | null) => {
      this.env.countComparison()
      return compareJoinKeys(a, b)
    }
    outer.sort((a, b) => compareKeys(a.key, b.key))
    inner.sort((a, b) => compareKeys(a.key, b.key))
    const preview = <T extends { key: JoinKey | null }>(rows: T[], id: (row: T) => number) => ({
      order: rows.slice(0, SORT_PREVIEW).map(id),
      keys: rows.slice(0, SORT_PREVIEW).map((row) => row.key),
    })
    const outerPreview = preview(outer, (row) => row.left)
    const innerPreview = preview(inner, (row) => row.rowId)
    this.record(() => ({ type: 'sort', node, side: 'outer', count: outer.length, ...outerPreview }))
    this.record(() => ({ type: 'sort', node, side: 'inner', count: inner.length, ...innerPreview }))

    let next = 0
    let index = 0
    while (index < outer.length) {
      const current = outer[index]
      if (!current) break
      // Equal outer keys share one group of inner rows.
      let end = index + 1
      while (end < outer.length && current.key !== null) {
        const following = outer[end]
        if (!following || compareKeys(following.key, current.key) !== 0) break
        end += 1
      }
      let group: typeof inner = []
      if (current.key !== null) {
        while (next < inner.length) {
          const row = inner[next]
          if (!row || compareKeys(row.key, current.key) >= 0) break
          next += 1
        }
        let stop = next
        while (stop < inner.length) {
          const row = inner[stop]
          if (!row || compareKeys(row.key, current.key) !== 0) break
          stop += 1
        }
        group = inner.slice(next, stop)
      }
      for (const row of outer.slice(index, end)) {
        row.tuple.forEach((rowId, source) => {
          if (source < level) this.tuple[source] = rowId
        })
        let matched = false
        for (const candidate of group) {
          matched = this.pair(level, row.left, candidate.rowId, on, sink) || matched
        }
        this.tuple[level] = -1
        if (!matched && isLeft) this.keepUnmatched(level, row.left, sink)
      }
      index = end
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
