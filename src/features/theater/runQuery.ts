import type { DataConfig } from '../../engine/data/types'
import type { Schema } from '../../engine/schema/types'
import { JobError, SupersededError } from '../../workers/jobClient'
import { createQueryWorkerClient, type QueryJobRunner } from '../../workers/queryWorkerClient'
import { theaterStore } from './theaterStore'

let runner: QueryJobRunner | null = null

/** Runs the query in the engine worker and puts the outcome in the theater store. */
export async function runTheaterQuery(
  schema: Schema,
  config: DataConfig,
  sql: string,
): Promise<void> {
  runner ??= createQueryWorkerClient()
  const store = theaterStore.getState()
  store.started()
  try {
    store.finished(await runner.run(schema, config, sql))
  } catch (error) {
    if (error instanceof SupersededError) return
    const line = error instanceof JobError ? error.line : null
    store.failed({ message: error instanceof Error ? error.message : String(error), line })
  }
}
