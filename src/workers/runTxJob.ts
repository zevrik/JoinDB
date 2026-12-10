import { generateDataset } from '../engine/data/generateDataset'
import { toTxTables } from '../engine/tx/fromDataset'
import type { TxJobRequest, TxJobResponse } from './txProtocol'

/**
 * Generates the whole dataset, as the other tabs do, then keeps the playground's first rows of each
 * table. Generating fewer rows would give different ones.
 */
export function runTxJob(request: TxJobRequest): TxJobResponse {
  const { id, schema, config } = request
  try {
    const { dataset } = generateDataset(schema, config)
    return { id, ok: true, result: { tables: toTxTables(schema, dataset) } }
  } catch (error) {
    return { id, ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}
