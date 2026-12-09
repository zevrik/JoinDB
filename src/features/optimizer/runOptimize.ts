import type { DataConfig } from '../../engine/data/types'
import type { IndexDef } from '../../engine/index/types'
import type { Schema } from '../../engine/schema/types'
import { JobError, SupersededError } from '../../workers/jobClient'
import {
  createOptimizeWorkerClient,
  type OptimizeJobRunner,
} from '../../workers/optimizeWorkerClient'
import { optimizerStore } from './optimizerStore'

let runner: OptimizeJobRunner | null = null

/** Finds rewrites of the query and checks each one on the user's data, in a worker. */
export async function runOptimize(
  schema: Schema,
  config: DataConfig,
  sql: string,
  indexes: IndexDef[],
): Promise<void> {
  runner ??= createOptimizeWorkerClient()
  const store = optimizerStore.getState()
  store.started(sql)
  try {
    store.finished(await runner.run({ schema, config, sql, indexes }))
  } catch (error) {
    if (error instanceof SupersededError) return
    const line = error instanceof JobError ? error.line : null
    store.failed({ message: error instanceof Error ? error.message : String(error), line })
  }
}
