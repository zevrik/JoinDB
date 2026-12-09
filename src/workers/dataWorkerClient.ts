import type { DataConfig } from '../engine/data/types'
import type { Schema } from '../engine/schema/types'
import type { DataJobRequest, DataJobResult } from './dataProtocol'
import { createJobClient } from './jobClient'

export { SupersededError } from './jobClient'

export type DataJobRunner = {
  /** Runs a job. Starting another one first rejects this one with a `SupersededError`. */
  run: (schema: Schema, config: DataConfig, previewRows: number) => Promise<DataJobResult>
  dispose: () => void
}

/** Generates and summarizes datasets in a Web Worker. */
export function createDataWorkerClient(): DataJobRunner {
  const client = createJobClient<Omit<DataJobRequest, 'id'>, DataJobResult>(
    () => new Worker(new URL('./dataWorker.ts', import.meta.url), { type: 'module' }),
  )
  return {
    run: (schema, config, previewRows) => client.run({ schema, config, previewRows }),
    dispose: client.dispose,
  }
}
