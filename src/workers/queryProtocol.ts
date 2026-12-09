import type { DataConfig, Value } from '../engine/data/types'
import type { Cost, PlanNode, Step } from '../engine/query/types'
import type { Schema } from '../engine/schema/types'
import type { JobResponse } from './jobClient'

export type QueryJobRequest = {
  id: number
  schema: Schema
  /** The Data tab's settings: the worker regenerates the same rows from the seed. */
  config: DataConfig
  sql: string
}

/** One FROM source and the base rows the playback can show, by row id. */
export type SourceSnapshot = {
  alias: string
  table: string
  columns: string[]
  rowCount: number
  rows: [rowId: number, values: Value[]][]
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
  sources: SourceSnapshot[]
  durationMs: number
}

export type QueryJobResponse = JobResponse<QueryJobResult>
