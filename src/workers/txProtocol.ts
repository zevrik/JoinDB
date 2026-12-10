import type { DataConfig } from '../engine/data/types'
import type { Schema } from '../engine/schema/types'
import type { TxTableInput } from '../engine/tx/types'
import type { JobResponse } from './jobClient'

export type TxJobRequest = { id: number; schema: Schema; config: DataConfig }

/** The first rows of each table, the same ones the other tabs show. */
export type TxJobResult = { tables: TxTableInput[] }

export type TxJobResponse = JobResponse<TxJobResult>
