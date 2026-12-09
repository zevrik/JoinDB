import type { DataConfig } from '../../engine/data/types'
import type { IndexDef } from '../../engine/index/types'
import type { Schema } from '../../engine/schema/types'
import { JobError, SupersededError } from '../../workers/jobClient'
import { createQueryWorkerClient, type QueryJobRunner } from '../../workers/queryWorkerClient'
import { theaterStore } from './theaterStore'

let runner: QueryJobRunner | null = null

/**
 * Runs the query in the engine worker, with the join algorithm picked in the theater, and puts the
 * outcome in the theater store. `autoplay` is off when an index changed: the user wants to see the new totals, not watch from step 1 again.
 */
export async function runTheaterQuery(
  schema: Schema,
  config: DataConfig,
  sql: string,
  indexes: IndexDef[],
  autoplay = true,
): Promise<void> {
  runner ??= createQueryWorkerClient()
  const store = theaterStore.getState()
  store.started(sql)
  try {
    store.finished(await runner.run(schema, config, sql, indexes, store.joinAlgorithm), autoplay)
  } catch (error) {
    if (error instanceof SupersededError) return
    const line = error instanceof JobError ? error.line : null
    store.failed({ message: error instanceof Error ? error.message : String(error), line })
  }
}
