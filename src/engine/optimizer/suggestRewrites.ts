import type { IndexDef } from '../index/types'
import { bindQuery } from '../query/bindQuery'
import { parseQuery } from '../query/parseQuery'
import type { Schema } from '../schema/types'
import { formatQuery } from './formatQuery'
import { listColumns } from './listColumns'
import { moveFilters } from './moveFilters'
import { subqueryToJoin } from './subqueryToJoin'
import type { RuleContext, Suggestion } from './types'
import { unwrapIndexedColumn } from './unwrapIndexedColumn'

const RULES = [moveFilters, unwrapIndexedColumn, subqueryToJoin, listColumns] as const

/**
 * Rule-based rewrites of one SELECT, each with its reason and SQL. These are candidates: the
 * worker runs every one against the original on the user's data before calling it faster.
 * Throws `QueryError` when the SQL does not run.
 */
export function suggestRewrites(
  sql: string,
  schema: Schema,
  indexes: readonly IndexDef[] = [],
): Suggestion[] {
  const query = parseQuery(sql)
  const context: RuleContext = { query, bound: bindQuery(query, schema), schema, indexes }
  return RULES.flatMap((rule) => rule(context)).map(({ query: rewritten, ...rest }) => ({
    ...rest,
    sql: formatQuery(rewritten),
  }))
}
