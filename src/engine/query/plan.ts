import type { AccessPlan } from './accessPaths'
import { formatBound, walk, type BoundExpr, type BoundQuery } from './bindQuery'
import type { SourceData } from './evaluate'
import type { JoinStrategy } from './joinKeys'
import type { PlanNode } from './types'

const JOIN_LABELS = {
  inner: 'Nested loop join',
  left: 'Nested loop left join',
  cross: 'Nested loop cross join',
} as const

const INDEX_JOIN_LABELS = {
  inner: 'Index nested loop join',
  left: 'Index nested loop left join',
  cross: 'Index nested loop join',
} as const

const HASH_JOIN_LABELS = { inner: 'Hash join', left: 'Hash left join', cross: 'Hash join' } as const
const MERGE_JOIN_LABELS = {
  inner: 'Merge join',
  left: 'Merge left join',
  cross: 'Merge join',
} as const

/**
 * The operators the executor runs, in execution order. Ids match the `node` of every step, so the
 * UI can light up the operator that is working.
 */
export function buildPlan(
  query: BoundQuery,
  data: readonly SourceData[],
  access: AccessPlan,
  joins: readonly JoinStrategy[] = [],
): PlanNode[] {
  const nodes: PlanNode[] = []
  const format = (expr: Parameters<typeof formatBound>[0]) => formatBound(expr, query)
  let last: string | null = null
  const add = (node: Omit<PlanNode, 'inputs'>, inputs: string[] = last ? [last] : []) => {
    nodes.push({ ...node, inputs })
    last = node.id
  }

  // Subqueries run first, once each; they feed the operator that uses their rows.
  query.subqueries.forEach((subquery, index) => {
    const tables = subquery.sources.map((source) => source.table).join(', ')
    nodes.push({
      id: `subquery:${index}`,
      kind: 'subquery',
      label: 'Subquery, run once',
      detail: `${subquery.outputs[0]?.name ?? '?'}${tables ? ` from ${tables}` : ''}`,
      inputs: [],
    })
  })

  query.sources.forEach((source, index) => {
    const rows = (data[index]?.rowCount ?? 0).toLocaleString('en-US')
    const name = source.alias === source.table ? source.table : `${source.table} AS ${source.alias}`
    const path = access.paths[index]
    // The node id stays scan:i whichever way the table is read, so the UI can morph it in place.
    const scan: PlanNode =
      path && path.kind !== 'scan'
        ? {
            id: `scan:${index}`,
            kind: path.kind,
            label: `${path.kind === 'seek' ? 'Index seek' : 'Index lookup'} ${name}`,
            detail: `${path.index.name}: ${format(path.condition)}`,
            inputs: [],
          }
        : {
            id: `scan:${index}`,
            kind: 'scan',
            label: `Scan ${name}`,
            detail: `${rows} rows`,
            inputs: [],
          }
    nodes.push(scan)
    if (index === 0) {
      last = scan.id
      return
    }
    const on = access.on[index] ?? null
    const algorithm = joins[index]?.algorithm ?? 'nested'
    let labels: Record<'inner' | 'left' | 'cross', string> = JOIN_LABELS
    if (algorithm === 'hash') labels = HASH_JOIN_LABELS
    else if (algorithm === 'merge') labels = MERGE_JOIN_LABELS
    else if (path?.kind === 'lookup') labels = INDEX_JOIN_LABELS
    add(
      {
        id: `join:${index}`,
        kind: 'join',
        label: labels[source.join],
        detail: on ? `ON ${format(on)}` : null,
        algorithm,
      },
      [last ?? '', scan.id],
    )
  })

  if (access.where)
    add({
      id: 'filter:where',
      kind: 'filter',
      label: 'Filter',
      detail: `WHERE ${format(access.where)}`,
    })
  if (query.aggregated) {
    add({
      id: 'aggregate',
      kind: 'aggregate',
      label: query.groupBy.length > 0 ? 'Group' : 'Aggregate',
      detail: query.groupBy.length > 0 ? `GROUP BY ${query.groupBy.map(format).join(', ')}` : null,
    })
  }
  if (query.having)
    add({
      id: 'filter:having',
      kind: 'filter',
      label: 'Filter groups',
      detail: `HAVING ${format(query.having)}`,
    })
  if (query.distinct) add({ id: 'distinct', kind: 'distinct', label: 'Distinct', detail: null })
  if (query.orderBy.length > 0) {
    const items = query.orderBy.map(
      (item) => `${format(item.expr)}${item.descending ? ' DESC' : ''}`,
    )
    add({ id: 'sort', kind: 'sort', label: 'Sort', detail: `ORDER BY ${items.join(', ')}` })
  }
  if (query.limit !== null || query.offset > 0) {
    const parts = [
      query.limit !== null ? `LIMIT ${query.limit}` : null,
      query.offset > 0 ? `OFFSET ${query.offset}` : null,
    ]
    add({ id: 'limit', kind: 'limit', label: 'Limit', detail: parts.filter(Boolean).join(' ') })
  }
  add({
    id: 'project',
    kind: 'project',
    label: 'Result',
    detail: query.outputs.map((output) => output.name).join(', '),
  })
  query.subqueries.forEach((_, index) => {
    const consumer =
      nodes.find((node) => node.id === consumerOf(index, query, access)) ?? nodes.at(-1)
    consumer?.inputs.push(`subquery:${index}`)
  })
  return nodes
}

function uses(expr: BoundExpr | null, subquery: number): boolean {
  let found = false
  if (expr)
    walk(expr, (node) => {
      if (node.kind === 'inSubquery' && node.subquery === subquery) found = true
      return !found
    })
  return found
}

/** The plan node whose condition uses the subquery's rows. */
function consumerOf(subquery: number, query: BoundQuery, access: AccessPlan): string {
  const level = access.on.findIndex((on) => uses(on, subquery))
  if (level > 0) return `join:${level}`
  if (uses(access.where, subquery)) return 'filter:where'
  if (uses(query.having, subquery)) return 'filter:having'
  return 'project'
}
