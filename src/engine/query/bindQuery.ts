import { ownEntry } from '../data/ownEntry'
import { sameIdentifier } from '../schema/identifiers'
import type { Schema } from '../schema/types'
import { formatColumnName, formatExpr } from './formatExpr'
import {
  QueryError,
  type Expr,
  type ExprOf,
  type JoinType,
  type NameRef,
  type QuerySource,
  type SelectQuery,
} from './types'

export type BoundColumn = { kind: 'column'; source: number; columnId: string; name: string }
/** ORDER BY by result column name or position. */
export type OutputRef = { kind: 'output'; index: number }
export type BoundExpr = ExprOf<BoundColumn | OutputRef>

export type BoundSource = QuerySource & {
  join: JoinType
  on: BoundExpr | null
  columnIds: string[]
}

export type BoundQuery = {
  sources: BoundSource[]
  outputs: { name: string; expr: BoundExpr }[]
  where: BoundExpr | null
  groupBy: BoundExpr[]
  having: BoundExpr | null
  orderBy: { expr: BoundExpr; descending: boolean; nulls: 'first' | 'last' | null }[]
  /** True with GROUP BY or any aggregate: rows are folded into groups before output. */
  aggregated: boolean
  distinct: boolean
  limit: number | null
  offset: number
  /** Bound subqueries of `inSubquery` expressions, by index. Each has one output. */
  subqueries: BoundQuery[]
}

/** Functions and how many arguments each takes. */
export const FUNCTIONS: Record<string, { min: number; max: number }> = {
  LOWER: { min: 1, max: 1 },
  UPPER: { min: 1, max: 1 },
  LENGTH: { min: 1, max: 1 },
  ABS: { min: 1, max: 1 },
  ROUND: { min: 1, max: 2 },
  COALESCE: { min: 1, max: Number.POSITIVE_INFINITY },
  NULLIF: { min: 2, max: 2 },
}

/** Resolves table and column names against the schema and checks the query makes sense. */
export function bindQuery(query: SelectQuery, schema: Schema): BoundQuery {
  const sources = bindSources(query, schema)
  const subqueries = query.subqueries.map((subquery) => bindSubquery(subquery, schema, sources))
  const all = sources.length

  const bind = (expr: Expr, visible: number): BoundExpr =>
    mapColumns(expr, (ref) => resolveColumn(ref, sources, visible))

  sources.forEach((source, index) => {
    const item = query.from[index]
    if (item?.on) {
      source.on = bind(item.on, index + 1)
      if (containsAggregate(source.on)) {
        throw new QueryError('Aggregates like COUNT() cannot be used in ON. Use HAVING.')
      }
    }
  })

  const outputs = query.columns.flatMap((item) => {
    if (item.kind === 'star') return expandStar(item.table, sources)
    const expr = bind(item.expr, all)
    const name =
      item.alias ?? (item.expr.kind === 'column' ? item.expr.name : formatParsed(item.expr))
    return [{ name, expr }]
  })
  if (outputs.length === 0) throw new QueryError('Select at least one column.')

  const where = query.where ? bind(query.where, all) : null
  if (where && containsAggregate(where)) {
    throw new QueryError('Aggregates like COUNT() cannot be used in WHERE. Use HAVING.')
  }

  const groupBy = query.groupBy.map((expr) => bindGroupItem(expr, outputs, (e) => bind(e, all)))
  const having = query.having ? bind(query.having, all) : null
  const orderBy = query.orderBy.map((item) => ({
    expr: bindOrderItem(item.expr, outputs, (e) => bind(e, all)),
    descending: item.descending,
    nulls: item.nulls,
  }))

  const aggregated =
    groupBy.length > 0 ||
    outputs.some((output) => containsAggregate(output.expr)) ||
    (having !== null && containsAggregate(having)) ||
    orderBy.some((item) => containsAggregate(item.expr))
  if (having && !aggregated) throw new QueryError('HAVING needs GROUP BY or an aggregate.')

  if (aggregated) {
    for (const output of outputs) checkGrouped(output.expr, groupBy, sources)
    if (having) checkGrouped(having, groupBy, sources)
    for (const item of orderBy) checkGrouped(item.expr, groupBy, sources)
  }

  return {
    sources,
    outputs,
    where,
    groupBy,
    having,
    orderBy,
    aggregated,
    distinct: query.distinct,
    limit: query.limit,
    offset: query.offset,
    subqueries,
  }
}

/** A subquery runs on its own, once: it cannot read the outer query's rows. */
function bindSubquery(query: SelectQuery, schema: Schema, outer: BoundSource[]): BoundQuery {
  let bound: BoundQuery
  try {
    bound = bindQuery(query, schema)
  } catch (error) {
    const usesOuter = outer.some(
      (source) => error instanceof QueryError && error.message.includes(`"${source.alias}`),
    )
    if (usesOuter) {
      throw new QueryError(
        'A subquery that reads the outer query’s tables is not supported yet. Write it as a JOIN.',
      )
    }
    throw error
  }
  if (bound.outputs.length !== 1) {
    throw new QueryError('The SELECT inside IN ( ) must return exactly one column.')
  }
  return bound
}

function bindSources(query: SelectQuery, schema: Schema): BoundSource[] {
  const sources: BoundSource[] = []
  for (const item of query.from) {
    const table = schema.tables.find((candidate) => sameIdentifier(candidate.name, item.table))
    if (!table) {
      const known = schema.tables.map((candidate) => candidate.name).join(', ')
      throw new QueryError(
        known
          ? `Table "${item.table}" does not exist. Tables: ${known}.`
          : `Table "${item.table}" does not exist. Build a schema in the Schema tab first.`,
      )
    }
    const alias = item.alias ?? table.name
    if (sources.some((source) => sameIdentifier(source.alias, alias))) {
      throw new QueryError(`"${alias}" appears twice in FROM. Give one of them an alias.`)
    }
    sources.push({
      alias,
      table: table.name,
      tableId: table.id,
      columns: table.columns.map((column) => column.name),
      columnIds: table.columns.map((column) => column.id),
      join: item.join,
      on: null,
    })
  }
  return sources
}

function resolveColumn(ref: NameRef, sources: BoundSource[], visible: number): BoundColumn {
  const inScope = sources.slice(0, visible)
  const find = (sourceIndex: number): BoundColumn | null => {
    const source = sources[sourceIndex]
    const columnIndex = source?.columns.findIndex((name) => sameIdentifier(name, ref.name)) ?? -1
    const columnId = source?.columnIds[columnIndex]
    const name = source?.columns[columnIndex]
    return source && columnId && name
      ? { kind: 'column', source: sourceIndex, columnId, name }
      : null
  }

  if (ref.table) {
    const table = ref.table
    const index = inScope.findIndex((source) => sameIdentifier(source.alias, table))
    if (index === -1) {
      const later = sources.some((source) => sameIdentifier(source.alias, table))
      throw new QueryError(
        later
          ? `"${table}" is joined later, so this ON clause cannot use it yet.`
          : `Unknown table "${table}". Use a table name or alias from FROM.`,
      )
    }
    const column = find(index)
    if (!column) throw new QueryError(`Column "${table}.${ref.name}" does not exist.`)
    return column
  }

  const matches = inScope.flatMap((_, index) => find(index) ?? [])
  const [match] = matches
  if (!match) {
    throw new QueryError(
      sources.length === 0
        ? `Column "${ref.name}" needs a FROM clause.`
        : `Column "${ref.name}" does not exist in ${inScope.map((source) => source.alias).join(', ')}.`,
    )
  }
  if (matches.length > 1) {
    const options = matches.map((column) => `${sources[column.source]?.alias}.${column.name}`)
    throw new QueryError(`Column "${ref.name}" is ambiguous. Write ${options.join(' or ')}.`)
  }
  return match
}

function expandStar(table: string | null, sources: BoundSource[]) {
  const picked = table ? sources.filter((source) => sameIdentifier(source.alias, table)) : sources
  if (table && picked.length === 0) throw new QueryError(`Unknown table "${table}" in ${table}.*.`)
  if (picked.length === 0) throw new QueryError('SELECT * needs a FROM clause.')
  return picked.flatMap((source) => {
    const sourceIndex = sources.indexOf(source)
    return source.columns.map((name, index) => ({
      name,
      expr: {
        kind: 'column',
        source: sourceIndex,
        columnId: source.columnIds[index] ?? '',
        name,
      } satisfies BoundExpr,
    }))
  })
}

/** GROUP BY accepts a position (`GROUP BY 1`) or a result alias as well as an expression. */
function bindGroupItem(
  expr: Expr,
  outputs: { name: string; expr: BoundExpr }[],
  bind: (expr: Expr) => BoundExpr,
): BoundExpr {
  const position = positionOf(expr)
  if (position !== null) {
    const output = outputs[position - 1]
    if (!output)
      throw new QueryError(
        `GROUP BY ${position} is out of range: there are ${outputs.length} columns.`,
      )
    if (containsAggregate(output.expr)) throw new QueryError('GROUP BY cannot use an aggregate.')
    return output.expr
  }
  try {
    return bind(expr)
  } catch (error) {
    const alias =
      expr.kind === 'column' && !expr.table
        ? outputs.find((o) => sameIdentifier(o.name, expr.name))
        : undefined
    if (alias && !containsAggregate(alias.expr)) return alias.expr
    throw error
  }
}

/** ORDER BY prefers result names and positions, as SQL does, then falls back to expressions. */
function bindOrderItem(
  expr: Expr,
  outputs: { name: string; expr: BoundExpr }[],
  bind: (expr: Expr) => BoundExpr,
): BoundExpr {
  const position = positionOf(expr)
  if (position !== null) {
    if (!outputs[position - 1]) {
      throw new QueryError(
        `ORDER BY ${position} is out of range: there are ${outputs.length} columns.`,
      )
    }
    return { kind: 'output', index: position - 1 }
  }
  if (expr.kind === 'column' && !expr.table) {
    const index = outputs.findIndex((output) => sameIdentifier(output.name, expr.name))
    if (index !== -1) return { kind: 'output', index }
  }
  return bind(expr)
}

function positionOf(expr: Expr): number | null {
  return expr.kind === 'literal' && typeof expr.value === 'number' && Number.isInteger(expr.value)
    ? expr.value
    : null
}

/** Rebuilds an expression with every column reference replaced, checking functions on the way. */
export function mapColumns(
  expr: Expr,
  resolve: (ref: NameRef) => BoundColumn,
  insideAggregate = false,
): BoundExpr {
  const map = (inner: Expr) => mapColumns(inner, resolve, insideAggregate)
  switch (expr.kind) {
    case 'column':
      return resolve(expr)
    case 'literal':
      return expr
    case 'negate':
    case 'not':
      return { ...expr, operand: map(expr.operand) }
    case 'and':
    case 'or':
    case 'concat':
      return { ...expr, left: map(expr.left), right: map(expr.right) }
    case 'compare':
    case 'arithmetic':
      return { ...expr, left: map(expr.left), right: map(expr.right) }
    case 'like':
      return { ...expr, operand: map(expr.operand), pattern: map(expr.pattern) }
    case 'isNull':
      return { ...expr, operand: map(expr.operand) }
    case 'in':
      return { ...expr, operand: map(expr.operand), list: expr.list.map(map) }
    case 'inSubquery':
      return { ...expr, operand: map(expr.operand) }
    case 'between':
      return { ...expr, operand: map(expr.operand), low: map(expr.low), high: map(expr.high) }
    case 'function': {
      const arity = ownEntry(FUNCTIONS, expr.name)
      if (!arity)
        throw new QueryError(
          `Unknown function ${expr.name}(). Supported: ${Object.keys(FUNCTIONS).join(', ')}.`,
        )
      if (expr.args.length < arity.min || expr.args.length > arity.max) {
        throw new QueryError(`${expr.name}() was given ${expr.args.length} arguments.`)
      }
      return { ...expr, args: expr.args.map(map) }
    }
    case 'aggregate':
      if (insideAggregate) throw new QueryError('An aggregate cannot contain another aggregate.')
      return {
        ...expr,
        arg: expr.arg ? mapColumns(expr.arg, resolve, true) : null,
      }
  }
}

export function containsAggregate(expr: BoundExpr): boolean {
  let found = false
  walk(expr, (node) => {
    if (node.kind === 'aggregate') found = true
    return node.kind !== 'aggregate'
  })
  return found
}

/** Visits every node; `visit` returns false to skip a node's children. */
export function walk(expr: BoundExpr, visit: (node: BoundExpr) => boolean): void {
  if (!visit(expr)) return
  for (const child of childrenOf(expr)) walk(child, visit)
}

function childrenOf(expr: BoundExpr): BoundExpr[] {
  switch (expr.kind) {
    case 'negate':
    case 'not':
    case 'isNull':
    case 'inSubquery':
      return [expr.operand]
    case 'and':
    case 'or':
    case 'compare':
    case 'arithmetic':
    case 'concat':
      return [expr.left, expr.right]
    case 'like':
      return [expr.operand, expr.pattern]
    case 'in':
      return [expr.operand, ...expr.list]
    case 'between':
      return [expr.operand, expr.low, expr.high]
    case 'function':
      return expr.args
    case 'aggregate':
      return expr.arg ? [expr.arg] : []
    default:
      return []
  }
}

/** Outside aggregates, an aggregated query may only use GROUP BY expressions. */
function checkGrouped(expr: BoundExpr, groupBy: BoundExpr[], sources: BoundSource[]): void {
  const keys = new Set(groupBy.map((item) => JSON.stringify(item)))
  walk(expr, (node) => {
    if (node.kind === 'aggregate' || keys.has(JSON.stringify(node))) return false
    if (node.kind === 'column') {
      const label = `${sources[node.source]?.alias}.${node.name}`
      throw new QueryError(
        `Column ${label} must be in GROUP BY or inside an aggregate like COUNT().`,
      )
    }
    return true
  })
}

function formatParsed(expr: Expr): string {
  return formatExpr(expr, (column) =>
    column.kind === 'column' ? formatColumnName(column.table, column.name) : '',
  )
}

export function formatBound(
  expr: BoundExpr,
  query: Pick<BoundQuery, 'sources' | 'outputs'>,
): string {
  return formatExpr(expr, (column) =>
    column.kind === 'output'
      ? (query.outputs[column.index]?.name ?? '?')
      : formatColumnName(query.sources[column.source]?.alias ?? null, column.name),
  )
}
