import { createJobClient } from './jobClient'
import type { OptimizeRequest, OptimizeResult } from './optimizeProtocol'

export type OptimizeSettings = Omit<OptimizeRequest, 'id'>

export type OptimizeJobRunner = {
  run: (settings: OptimizeSettings) => Promise<OptimizeResult>
  dispose: () => void
}

/** Finds and checks rewrites in a Web Worker. */
export function createOptimizeWorkerClient(): OptimizeJobRunner {
  const client = createJobClient<OptimizeSettings, OptimizeResult>(
    () => new Worker(new URL('./optimizeWorker.ts', import.meta.url), { type: 'module' }),
  )
  return { run: (settings) => client.run(settings), dispose: client.dispose }
}
