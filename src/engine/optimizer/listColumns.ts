import { conjuncts } from '../query/accessPaths'
import type { BoundExpr } from '../query/bindQuery'
import type { SelectItem } from '../query/types'
import type { Rewrite, RuleContext } from './types'

/**
 * `SELECT *` over a join returns both sides of every join key: `o.customer_id` next to `c.id`,
 * equal in every row. Listing the columns drops the copies, so each result row carries less.
 * Only for keys an inner join or WHERE made equal: a LEFT JOIN can leave one side NULL.
 */
export function listColumns({ query, bound }: RuleContext): Rewrite[] {
  if (bound.sources.length < 2 || !query.columns.some((item) => item.kind === 'star')) return []

  const copies = new Map<string, string>()
  const label = (column: Extract<BoundExpr, { kind: 'column' }>) =>
    `${bound.sources[column.source]?.alias ?? '?'}.${column.name}`
  const equalities = [
    ...bound.sources.flatMap((source) => (source.join === 'left' ? [] : conjuncts(source.on))),
    ...conjuncts(bound.where),
  ]
  for (const part of equalities) {
    if (part.kind !== 'compare' || part.op !== '=') continue
    const { left, right } = part
    if (left.kind !== 'column' || right.kind !== 'column' || left.source === right.source) continue
    const [first, later] = left.source < right.source ? [left, right] : [right, left]
    const key = `${later.source}:${later.columnId}`
    if (!copies.has(key)) copies.set(key, `${label(later)} repeats ${label(first)}`)
  }
  if (copies.size === 0) return []

  const columns: SelectItem[] = []
  const keep: number[] = []
  const dropped: string[] = []
  let position = 0
  for (const item of query.columns) {
    if (item.kind === 'expr') {
      columns.push(item)
      keep.push(position++)
      continue
    }
    const sources = bound.sources.filter(
      (source) => !item.table || source.alias.toLowerCase() === item.table.toLowerCase(),
    )
    for (const source of sources) {
      const level = bound.sources.indexOf(source)
      source.columns.forEach((name, at) => {
        const copy = copies.get(`${level}:${source.columnIds[at] ?? ''}`)
        if (copy) {
          if (!dropped.includes(copy)) dropped.push(copy)
        } else {
          columns.push({
            kind: 'expr',
            expr: { kind: 'column', table: source.alias, name },
            alias: null,
          })
          keep.push(position)
        }
        position += 1
      })
    }
  }
  if (dropped.length === 0) return []

  return [
    {
      rule: 'list-columns',
      title: 'List the columns instead of SELECT *',
      reason: `SELECT * returns both sides of each join key, equal in every row: ${dropped.join(', ')}. Listing the columns drops ${dropped.length === 1 ? 'the copy' : 'the copies'}, so every result row carries less. The work to find the rows stays the same.`,
      query: { ...query, columns },
      keep,
      algorithm: 'nested',
    },
  ]
}
