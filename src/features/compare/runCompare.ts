import type { DataConfig } from '../../engine/data/types'
import type { IndexDef } from '../../engine/index/types'
import type { Schema } from '../../engine/schema/types'
import { createCompareWorkerClient, type CompareJobRunner } from '../../workers/compareWorkerClient'
import { SupersededError } from '../../workers/jobClient'
import { compareStore, type CompareQuery } from './compareStore'

let runner: CompareJobRunner | null = null

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/**
 * Runs every query on the current data, and at the same time, in a second worker, measures how
 * each one's cost grows with the data for the Break-it chart.
 */
export async function runComparison(
  schema: Schema,
  config: DataConfig,
  queries: CompareQuery[],
  indexes: IndexDef[],
): Promise<void> {
  runner ??= createCompareWorkerClient()
  const store = compareStore.getState()
  const settings = { schema, config, indexes, queries: queries.map((query) => query.sql) }
  store.started(queries)

  const compared = runner.compare(settings).then(
    (result) => compareStore.getState().finished(result),
    (error: unknown) => {
      if (!(error instanceof SupersededError)) compareStore.getState().failed(messageOf(error))
    },
  )
  const scaled = runner.scale(settings).then(
    (result) => compareStore.getState().scaleFinished(result),
    (error: unknown) => {
      if (!(error instanceof SupersededError)) compareStore.getState().scaleFailed(messageOf(error))
    },
  )
  await Promise.all([compared, scaled])
}
