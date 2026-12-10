import type { DataReport } from '../engine/normalize/report'
import { createJobClient } from './jobClient'
import type { NormalizeJobRequest } from './normalizeProtocol'

export { SupersededError } from './jobClient'

export type NormalizeJobRunner = {
  /** Runs a job. Starting another one first rejects this one with a `SupersededError`. */
  run: (request: Omit<NormalizeJobRequest, 'id'>) => Promise<DataReport>
  dispose: () => void
}

/** Checks dependencies and splits against a project table's rows in a Web Worker. */
export function createNormalizeWorkerClient(): NormalizeJobRunner {
  const client = createJobClient<Omit<NormalizeJobRequest, 'id'>, DataReport>(
    () => new Worker(new URL('./normalizeWorker.ts', import.meta.url), { type: 'module' }),
  )
  return { run: (request) => client.run(request), dispose: client.dispose }
}
