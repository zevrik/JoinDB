import { generateDataset } from '../engine/data/generateDataset'
import { summarizeDataset } from '../engine/data/summarizeDataset'
import { validateDataset } from '../engine/data/validateDataset'
import type { DataJobRequest, DataJobResponse } from './dataProtocol'

/** The worker's whole job, kept free of worker APIs so it runs in tests too. */
export function runDataJob(request: DataJobRequest): DataJobResponse {
  const { id, schema, config, previewRows } = request
  try {
    const started = performance.now()
    const { dataset, issues } = generateDataset(schema, config)
    const violations = validateDataset(schema, dataset)
    const summary = summarizeDataset(schema, config, dataset, previewRows)
    return {
      id,
      ok: true,
      result: {
        summary,
        issues: [...issues, ...violations],
        valid: violations.length === 0,
        durationMs: performance.now() - started,
      },
    }
  } catch (error) {
    return { id, ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}
