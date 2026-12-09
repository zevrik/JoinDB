import type { DataConfig } from '../engine/data/types'
import type { IndexDef } from '../engine/index/types'
import type { Suggestion } from '../engine/optimizer/types'
import type { Cost } from '../engine/query/types'
import type { Schema } from '../engine/schema/types'
import type { JobResponse } from './jobClient'

export type OptimizeRequest = {
  id: number
  schema: Schema
  config: DataConfig
  indexes: IndexDef[]
  sql: string
  /** A run past this much work counts as too big for the data; the default suits the UI. */
  maxWork?: number
}

/** What one version of the query cost on the user's data. */
export type Measured = {
  cost: Cost
  steps: number
  rowCount: number
  /** Result rows times columns: what the query hands back. */
  values: number
}

export type CheckedSuggestion = Suggestion & {
  /** Whether the rewrite returned the same rows as the original on the user's data. */
  verdict: 'same' | 'different' | 'unverified'
  /** Rows in the biggest table of the smaller copy the rows were compared on; null for the full data. */
  checkedOn: number | null
  /** Null when this version needed more work than the limit on the full data. */
  original: Measured | null
  rewrite: Measured | null
}

export type OptimizeResult = {
  /** The query as the rewrites print it, so a diff shows only what a rewrite changed. */
  formatted: string
  suggestions: CheckedSuggestion[]
  /** The work limit a run had on the full data. */
  maxWork: number
  largestTable: number
  durationMs: number
}

export type OptimizeResponse = JobResponse<OptimizeResult>
