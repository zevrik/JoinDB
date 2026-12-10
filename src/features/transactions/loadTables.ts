import type { DataConfig } from '../../engine/data/types'
import type { Schema } from '../../engine/schema/types'
import { SupersededError } from '../../workers/jobClient'
import { createTxWorkerClient, type TxJobRunner } from '../../workers/txWorkerClient'
import { txStore } from './txStore'

let runner: TxJobRunner | null = null

/** Identifies the tables a schema and data settings give, to skip rebuilding the same ones. */
export function tablesKeyOf(schema: Schema, config: DataConfig): string {
  return JSON.stringify([schema, config])
}

/** Builds the playground's tables from the project in the worker, unless they are current. */
export async function loadTables(schema: Schema, config: DataConfig): Promise<void> {
  const key = tablesKeyOf(schema, config)
  const state = txStore.getState()
  if (state.tablesKey === key && state.tablesStatus !== 'error') return
  state.tablesLoading(key)
  runner ??= createTxWorkerClient()
  try {
    const { tables } = await runner.run(schema, config)
    txStore.getState().tablesReady(key, tables)
  } catch (error) {
    if (error instanceof SupersededError) return
    txStore.getState().tablesFailed(error instanceof Error ? error.message : String(error))
  }
}
