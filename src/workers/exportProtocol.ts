import type { DataConfig } from '../engine/data/types'
import type { Schema } from '../engine/schema/types'
import type { JobResponse } from './jobClient'

/** The whole dataset as one SQL script, or one table as CSV. */
export type ExportFormat = { kind: 'sql' } | { kind: 'csv'; tableId: string }

export type ExportRequest = {
  id: number
  schema: Schema
  /** The rows are regenerated from the seed in the worker, exactly as the Data tab shows them. */
  config: DataConfig
  format: ExportFormat
}

export type ExportResult = { text: string; rows: number }

export type ExportResponse = JobResponse<ExportResult>
