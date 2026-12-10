import { generateDataset } from '../engine/data/generateDataset'
import type { Dataset } from '../engine/data/types'
import { reportOnData, tableRowsOf } from '../engine/normalize/report'
import type { NormalizeJobRequest, NormalizeJobResponse } from './normalizeProtocol'

/** The last dataset, kept because typing a dependency re-checks the same rows many times. */
let cached: { key: string; dataset: Dataset } | null = null

/** Checks the dependencies and splits against the table's full generated rows. */
export function runNormalizeJob(request: NormalizeJobRequest): NormalizeJobResponse {
  const { id, schema, config, tableId, fds, splits } = request
  try {
    const key = JSON.stringify([schema, config])
    if (cached?.key !== key) cached = { key, dataset: generateDataset(schema, config).dataset }
    const table = tableRowsOf(schema, cached.dataset, tableId)
    return { id, ok: true, result: reportOnData(table, fds, splits) }
  } catch (error) {
    return { id, ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}
