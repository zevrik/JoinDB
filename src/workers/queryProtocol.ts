import type { DataConfig, Value } from '../engine/data/types'
import type { IndexCost } from '../engine/index/indexCost'
import type { IndexDef } from '../engine/index/types'
import type { Cost, JoinAlgorithm, NodeStats, PlanNode, Step } from '../engine/query/types'
import type { Schema } from '../engine/schema/types'
import type { JobResponse } from './jobClient'

export type QueryJobRequest = {
  id: number
  schema: Schema
  /** The Data tab's settings: the worker regenerates the same rows from the seed. */
  config: DataConfig
  sql: string
  /** Indexes the user placed in the Index Lab. */
  indexes: IndexDef[]
  /** How joins pair rows; nested loops when left out. */
  joinAlgorithm?: JoinAlgorithm
}

/** One FROM source and the base rows the playback can show, by row id. */
export type SourceSnapshot = {
  alias: string
  table: string
  tableId: string
  columns: string[]
  rowCount: number
  rows: [rowId: number, values: Value[]][]
}

/** The same query with no indexes, for the before/after view. It can fail where indexes help. */
export type BaselineRun =
  { ok: true; cost: Cost; totalSteps: number; plan: PlanNode[] } | { ok: false; message: string }

export type IndexReport = IndexDef & {
  name: string
  table: string
  column: string
  /** True when the plan reads through this index. */
  used: boolean
  cost: IndexCost
}

export type QueryJobResult = {
  columns: string[]
  /** The first result rows; `rowCount` is the full count. */
  rows: Value[][]
  rowCount: number
  steps: Step[]
  costs: Cost[]
  totalSteps: number
  truncated: boolean
  cost: Cost
  plan: PlanNode[]
  nodeStats: Record<string, NodeStats>
  sources: SourceSnapshot[]
  /** Null when there are no indexes to compare against. */
  baseline: BaselineRun | null
  indexes: IndexReport[]
  /** The algorithm asked for. A join with no equality in ON still runs as a nested loop. */
  joinAlgorithm: JoinAlgorithm
  durationMs: number
}

export type QueryJobResponse = JobResponse<QueryJobResult>
