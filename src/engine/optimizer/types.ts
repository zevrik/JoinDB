import type { IndexDef } from '../index/types'
import type { BoundQuery } from '../query/bindQuery'
import type { JoinAlgorithm, SelectQuery } from '../query/types'
import type { Schema } from '../schema/types'

/** The rewrite rules, each from the roadmap's list. */
export type RuleId = 'move-filter' | 'unwrap-indexed-column' | 'subquery-to-join' | 'list-columns'

/** A rewrite of the user's query that should return the same rows for less work. */
export type Suggestion = {
  rule: RuleId
  title: string
  /** Why the rewrite helps, in plain words, naming the user's own tables and columns. */
  reason: string
  /** The rewritten query. */
  sql: string
  /**
   * Which of the original's result columns the rewrite returns, in order; null when it returns
   * them all. Verification compares the rows on these columns.
   */
  keep: number[] | null
  /** The join algorithm both versions are measured with. */
  algorithm: JoinAlgorithm
}

export type RuleContext = {
  query: SelectQuery
  bound: BoundQuery
  schema: Schema
  indexes: readonly IndexDef[]
}

/** What a rule returns: the rewritten query, still parsed. */
export type Rewrite = Omit<Suggestion, 'sql'> & { query: SelectQuery }
