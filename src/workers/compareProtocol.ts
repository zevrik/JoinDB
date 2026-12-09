import type { DataConfig } from '../engine/data/types'
import type { IndexDef } from '../engine/index/types'
import type { ScalePoint } from '../engine/query/costProjection'
import type { Cost } from '../engine/query/types'
import type { Schema } from '../engine/schema/types'
import type { JobResponse } from './jobClient'

/** The queries to compare and the data they all run on. */
export type CompareSettings = {
  schema: Schema
  config: DataConfig
  indexes: IndexDef[]
  queries: string[]
}

export type CompareRequest = CompareSettings & {
  id: number
  kind: 'compare'
  /** A run doing more work than this fails as too big; the default suits the UI. */
  maxWork?: number
}

/** One query's run on the current data, or why it could not run. */
export type QueryOutcome =
  | {
      ok: true
      cost: Cost
      steps: number
      rowCount: number
      /** Equal fingerprints mean the same rows, in any order. */
      fingerprint: string
      usedIndexes: string[]
      durationMs: number
    }
  | {
      ok: false
      message: string
      line: number | null
      /** Valid SQL that needed more work than a compare run allows on this data. */
      tooBig: boolean
    }

export type CompareResult = { outcomes: QueryOutcome[]; largestTable: number }

export type ScaleRequest = CompareSettings & {
  id: number
  kind: 'scale'
  /** Biggest-table sizes to measure at; the defaults suit the chart. */
  sizes?: number[]
  /** A run doing more work than this is the query's last measured size. */
  stopWork?: number
}

export type ScaleSeries = {
  /** Real runs, smallest first. Past the last one the chart projects. */
  points: ScalePoint[]
  /** Why measuring stopped before the biggest size, if it did. */
  stopped: string | null
}

export type ScaleResult = { series: ScaleSeries[]; durationMs: number }

export type CompareWorkerRequest = CompareRequest | ScaleRequest
export type CompareResponse = JobResponse<CompareResult>
export type ScaleResponse = JobResponse<ScaleResult>
