import type { DataConfig } from '../engine/data/types'
import type { Schema } from '../engine/schema/types'
import type { ExportFormat, ExportRequest, ExportResult } from './exportProtocol'
import { createJobClient } from './jobClient'

export type ExportRunner = {
  run: (schema: Schema, config: DataConfig, format: ExportFormat) => Promise<ExportResult>
  dispose: () => void
}

/** Regenerates the rows and writes the export file in a Web Worker. */
export function createExportWorkerClient(): ExportRunner {
  const client = createJobClient<Omit<ExportRequest, 'id'>, ExportResult>(
    () => new Worker(new URL('./exportWorker.ts', import.meta.url), { type: 'module' }),
  )
  return {
    run: (schema, config, format) => client.run({ schema, config, format }),
    dispose: client.dispose,
  }
}
