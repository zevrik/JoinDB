import { fileName } from '../../engine/data/exportData'
import type { DataConfig } from '../../engine/data/types'
import type { Schema } from '../../engine/schema/types'
import { downloadTextFile } from '../../lib/download'
import type { ExportFormat } from '../../workers/exportProtocol'
import { createExportWorkerClient, type ExportRunner } from '../../workers/exportWorkerClient'

let runner: ExportRunner | null = null

/**
 * Regenerates the rows in a worker, writes the file there, and hands it to the browser as a
 * download named after the project or the table.
 */
export async function exportData(
  schema: Schema,
  config: DataConfig,
  format: ExportFormat,
  name: string,
): Promise<void> {
  runner ??= createExportWorkerClient()
  const { text } = await runner.run(schema, config, format)
  if (format.kind === 'sql') downloadTextFile(fileName(name, 'sql'), text, 'application/sql')
  else downloadTextFile(fileName(name, 'csv'), text, 'text/csv')
}
