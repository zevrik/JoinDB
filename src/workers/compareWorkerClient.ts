import type { CompareResult, CompareSettings, ScaleResult } from './compareProtocol'
import { createJobClient } from './jobClient'

export type CompareJobRunner = {
  compare: (settings: CompareSettings) => Promise<CompareResult>
  /** Measures how each query's cost grows. Runs in its own worker, beside `compare`. */
  scale: (settings: CompareSettings) => Promise<ScaleResult>
  dispose: () => void
}

const createWorker = () =>
  new Worker(new URL('./compareWorker.ts', import.meta.url), { type: 'module' })

export function createCompareWorkerClient(): CompareJobRunner {
  const compare = createJobClient<CompareSettings & { kind: 'compare' }, CompareResult>(
    createWorker,
  )
  const scale = createJobClient<CompareSettings & { kind: 'scale' }, ScaleResult>(createWorker)
  return {
    compare: (settings) => compare.run({ ...settings, kind: 'compare' }),
    scale: (settings) => scale.run({ ...settings, kind: 'scale' }),
    dispose: () => {
      compare.dispose()
      scale.dispose()
    },
  }
}
