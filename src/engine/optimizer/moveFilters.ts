import { conjuncts, sourcesRead } from '../query/accessPaths'
import type { Expr, FromItem } from '../query/types'
import { joinAnd, splitAnd } from './exprTools'
import { formatQueryExpr } from './formatQuery'
import type { Rewrite, RuleContext } from './types'

/**
 * WHERE is checked only once every table is joined. A condition that needs fewer tables can sit
 * in the ON of the first inner join where they are all present, and drop rows before the later
 * tables are read for them. Exact for inner joins: a row ON rejects is one WHERE would reject.
 * Never into a LEFT JOIN's ON, which would keep the row with NULLs instead of dropping it.
 */
export function moveFilters({ query, bound }: RuleContext): Rewrite[] {
  const parts = splitAnd(query.where)
  const boundParts = conjuncts(bound.where)
  if (parts.length === 0 || parts.length !== boundParts.length) return []

  const last = query.from.length - 1
  const aliasOf = (level: number) => bound.sources[level]?.alias ?? '?'
  const stay: Expr[] = []
  const moved = new Map<number, Expr[]>()
  const notes: string[] = []

  parts.forEach((part, index) => {
    const boundPart = boundParts[index]
    const read = boundPart ? sourcesRead(boundPart) : new Set<number>()
    if (read.size === 0) {
      stay.push(part)
      return
    }
    const needed = Math.max(1, ...read)
    let target = -1
    for (let level = needed; level <= last; level += 1) {
      if (query.from[level]?.join !== 'left') {
        target = level
        break
      }
    }
    const item = query.from[target]
    const crossJoin = item?.join === 'cross'
    if (!item || (target === last && !crossJoin)) {
      stay.push(part)
      return
    }
    moved.set(target, [...(moved.get(target) ?? []), part])
    const condition = formatQueryExpr(part, query)
    const tables = [...read]
      .sort((a, b) => a - b)
      .map(aliasOf)
      .join(' and ')
    const later = bound.sources.slice(target + 1).map((source) => source.alias)
    notes.push(
      later.length > 0
        ? `${condition} needs only ${tables}, so in the join with ${aliasOf(target)} it drops rows before ${later.join(', ')} ${later.length === 1 ? 'is' : 'are'} read for them.`
        : `${condition} turns the cross join with ${aliasOf(target)} into a join on that condition, which indexes and hash joins can use.`,
    )
  })
  if (moved.size === 0) return []

  const from = query.from.map((item, level): FromItem => {
    const extra = moved.get(level)
    if (!extra) return item
    return {
      ...item,
      join: item.join === 'cross' ? 'inner' : item.join,
      on: joinAnd([...splitAnd(item.on), ...extra]),
    }
  })

  return [
    {
      rule: 'move-filter',
      title:
        moved.size === 1 && notes.length === 1
          ? 'Move a filter into the join'
          : 'Move filters into the joins',
      reason: `WHERE is checked only after every table is joined. ${notes.join(' ')}`,
      query: { ...query, from, where: joinAnd(stay) },
      keep: null,
      algorithm: 'nested',
    },
  ]
}
