import { useEffect, useState } from 'react'
import type { DatasetSummary } from '../../engine/data/summarizeDataset'
import type { DataConfig } from '../../engine/data/types'
import type { Schema } from '../../engine/schema/types'
import { createDataWorkerClient } from '../../workers/dataWorkerClient'

/** Rows shown per table: enough to see the data is the same, few enough to read. */
export const PREVIEW_ROWS = 5

export type SharedPreview =
  | { status: 'loading' }
  | { status: 'done'; summary: DatasetSummary }
  | { status: 'error'; message: string }

/** Regenerates the shared project's rows from its seed in a worker, as the owner's Data tab does. */
export function useSharedPreview(schema: Schema, config: DataConfig): SharedPreview {
  const [preview, setPreview] = useState<SharedPreview>({ status: 'loading' })

  useEffect(() => {
    const client = createDataWorkerClient()
    let current = true
    client.run(schema, config, PREVIEW_ROWS).then(
      (result) => current && setPreview({ status: 'done', summary: result.summary }),
      (error: unknown) =>
        current &&
        setPreview({
          status: 'error',
          message: error instanceof Error ? error.message : String(error),
        }),
    )
    return () => {
      current = false
      client.dispose()
    }
  }, [schema, config])

  return preview
}
