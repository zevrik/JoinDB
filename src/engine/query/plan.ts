import type { AccessPlan } from './accessPaths'
import { formatBound, type BoundQuery } from './bindQuery'
import type { SourceData } from './evaluate'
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

/**
 * The operators the executor runs, in execution order. Ids match the `node` of every step, so the
 * UI can light up the operator that is working.
 */
export function buildPlan(
  query: BoundQuery,
  data: readonly SourceData[],
  access: AccessPlan,
): PlanNode[] {
  const nodes: PlanNode[] = []
  const format = (expr: Parameters<typeof formatBound>[0]) => formatBound(expr, query)
  let last: string | null = null
  const add = (node: Omit<PlanNode, 'inputs'>, inputs: string[] = last ? [last] : []) => {
    nodes.push({ ...node, inputs })
    last = node.id
  }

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
    add(
      {
        id: `join:${index}`,
        kind: 'join',
        label: (path?.kind === 'lookup' ? INDEX_JOIN_LABELS : JOIN_LABELS)[source.join],
        detail: on ? `ON ${format(on)}` : null,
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
  return nodes
}
