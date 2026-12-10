import type { DataConfig } from '../engine/data/types'
import type { Schema } from '../engine/schema/types'
import { createJobClient } from './jobClient'
import type { TxJobRequest, TxJobResult } from './txProtocol'

export { SupersededError } from './jobClient'

export type TxJobRunner = {
  /** Runs a job. Starting another one first rejects this one with a `SupersededError`. */
  run: (schema: Schema, config: DataConfig) => Promise<TxJobResult>
  dispose: () => void
}

/** Builds the transactions playground's tables in a Web Worker. */
export function createTxWorkerClient(): TxJobRunner {
  const client = createJobClient<Omit<TxJobRequest, 'id'>, TxJobResult>(
    () => new Worker(new URL('./txWorker.ts', import.meta.url), { type: 'module' }),
  )
  return { run: (schema, config) => client.run({ schema, config }), dispose: client.dispose }
}
