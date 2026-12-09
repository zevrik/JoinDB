import type { DatasetSummary } from '../engine/data/summarizeDataset'
import type { DataConfig, DataIssue } from '../engine/data/types'
import type { Schema } from '../engine/schema/types'

export type DataJobRequest = {
  id: number
  schema: Schema
  config: DataConfig
  previewRows: number
}

/** Only a summary comes back: full rows stay in the worker and are rebuilt from the seed when needed. */
export type DataJobResult = {
  summary: DatasetSummary
  /** Generation problems first, then constraint violations found by validation. */
  issues: DataIssue[]
  /** True when no constraint is broken: every key unique, every foreign key matched. */
  valid: boolean
  durationMs: number
}

export type DataJobResponse =
  { id: number; ok: true; result: DataJobResult } | { id: number; ok: false; message: string }
