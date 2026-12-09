import { conjuncts } from '../query/accessPaths'
import { sameIdentifier } from '../schema/identifiers'
import type { Expr, FromItem } from '../query/types'
import { joinAnd, mapColumns, qualifyQuery, splitAnd } from './exprTools'
import { formatQuery, formatQueryExpr } from './formatQuery'
import type { Rewrite, RuleContext } from './types'

/**
 * `x IN (SELECT key FROM t …)` checks every row against the subquery's list one value at a time.
 * When `key` is unique in `t`, each row matches at most one row of `t`, so joining `t` on it
 * returns exactly the same rows, and a join can run as a hash join: one pass over each table.
 */
export function subqueryToJoin({ query, bound, schema }: RuleContext): Rewrite[] {
  const parts = splitAnd(query.where)
  if (parts.length !== conjuncts(bound.where).length) return []

  return parts.flatMap((part, index): Rewrite[] => {
    if (part.kind !== 'inSubquery' || part.negated) return []
    const subquery = query.subqueries[part.subquery]
    const boundSubquery = bound.subqueries[part.subquery]
    const [item] = subquery?.from ?? []
    const [selected] = subquery?.columns ?? []
    const output = boundSubquery?.outputs[0]?.expr
    if (!subquery || !boundSubquery || !item || subquery.from.length !== 1) return []
    if (boundSubquery.aggregated || subquery.distinct || subquery.limit !== null) return []
    if (subquery.offset > 0 || subquery.subqueries.length > 0) return []
    if (selected?.kind !== 'expr' || selected.expr.kind !== 'column' || output?.kind !== 'column')
      return []

    const table = schema.tables.find(
      (candidate) => candidate.id === boundSubquery.sources[0]?.tableId,
    )
    const column = table?.columns.find((candidate) => candidate.id === output.columnId)
    const keys = table?.columns.filter((candidate) => candidate.primaryKey).length ?? 0
    if (!table || !column || !(column.unique || (column.primaryKey && keys === 1))) return []

    // The joined table needs a name no outer table uses.
    const taken = (name: string) =>
      bound.sources.some((source) => sameIdentifier(source.alias, name))
    const base = item.alias ?? item.table
    let alias = base
    for (let n = 2; taken(alias); n += 1) alias = `${base}_${n}`
    const own = (expr: Expr) => mapColumns(expr, (ref) => ({ ...ref, table: alias }))

    const qualified = qualifyQuery(query, bound)
    const outerParts = splitAnd(qualified.where)
    const operand = outerParts[index]
    if (operand?.kind !== 'inSubquery') return []
    const on = joinAnd([
      { kind: 'compare', op: '=', left: own(selected.expr), right: operand.operand },
      ...splitAnd(subquery.where ? own(subquery.where) : null),
    ])
    const joined: FromItem = {
      table: item.table,
      alias: sameIdentifier(alias, item.table) ? null : alias,
      join: 'inner',
      on,
    }
    const keyName = `${table.name}.${column.name}`
    return [
      {
        rule: 'subquery-to-join',
        title: 'Turn the IN subquery into a join',
        reason: `${formatQueryExpr(part, query).replace(/\(SELECT .*\)$/, `(${formatQuery(subquery, true)})`)} builds a list, then checks every row against it one value at a time. ${keyName} is unique, so each row matches at most one ${table.name} row: a join returns the same rows, and can run as a hash join that reads each table once.`,
        query: {
          ...qualified,
          from: [...qualified.from, joined],
          where: joinAnd(outerParts.filter((_, at) => at !== index)),
        },
        keep: null,
        algorithm: 'hash',
      },
    ]
  })
}
