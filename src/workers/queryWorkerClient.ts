import type { DataConfig } from '../engine/data/types'
import type { IndexDef } from '../engine/index/types'
import type { JoinAlgorithm } from '../engine/query/types'
import type { Schema } from '../engine/schema/types'
import { createJobClient, type JobClient } from './jobClient'
import type { QueryJobRequest, QueryJobResult } from './queryProtocol'

export type QueryJobRunner = {
  run: (
    schema: Schema,
    config: DataConfig,
    sql: string,
    indexes: IndexDef[],
    joinAlgorithm?: JoinAlgorithm,
  ) => Promise<QueryJobResult>
  dispose: () => void
}

/** Runs queries through the engine in a Web Worker. */
export function createQueryWorkerClient(): QueryJobRunner {
  const client: JobClient<Omit<QueryJobRequest, 'id'>, QueryJobResult> = createJobClient(
    () => new Worker(new URL('./queryWorker.ts', import.meta.url), { type: 'module' }),
  )
  return {
    run: (schema, config, sql, indexes, joinAlgorithm = 'nested') =>
      client.run({ schema, config, sql, indexes, joinAlgorithm }),
    dispose: client.dispose,
  }
}
