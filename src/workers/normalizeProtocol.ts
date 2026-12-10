import type { DataConfig } from '../engine/data/types'
import type { DataReport } from '../engine/normalize/report'
import type { Fd } from '../engine/normalize/types'
import type { Schema } from '../engine/schema/types'
import type { JobResponse } from './jobClient'

export type NormalizeJobRequest = {
  id: number
  schema: Schema
  config: DataConfig
  tableId: string
  fds: Fd[]
  /** The tables after each split, as column lists, to check each one joins back. */
  splits: string[][][]
}

export type NormalizeJobResponse = JobResponse<DataReport>
