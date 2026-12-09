import { useEffect, useState } from 'react'
import type { DataConfig } from '../../engine/data/types'
import type { Schema } from '../../engine/schema/types'
import type { DataJobResult } from '../../workers/dataProtocol'
import { SupersededError } from '../../workers/dataWorkerClient'
import { getDataRunner } from './dataRunner'

export type DataJobState = {
  status: 'idle' | 'running' | 'done' | 'error'
  /** The latest finished result. Kept while a new job runs, so the screen does not flash empty. */
  result: DataJobResult | null
  error: string | null
  /** Goes up with every finished result; used to replay the preview's row cascade. */
  version: number
}

/** Rows to send back for the preview table. AGENTS.md: animate at most about 30 rows. */
export const PREVIEW_ROWS = 20

/** Waits this long after the last change before generating, so dragging a slider stays smooth. */
const DEBOUNCE_MS = 250

/** The last job that finished, and the inputs it was for. */
type Finished = {
  schema: Schema
  config: DataConfig
  result: DataJobResult | null
  error: string | null
  version: number
}

/** Regenerates the dataset in the worker whenever the schema or the settings change. */
export function useDataJob(schema: Schema, config: DataConfig): DataJobState {
  const [finished, setFinished] = useState<Finished | null>(null)
  const hasTables = schema.tables.length > 0

  useEffect(() => {
    if (!hasTables) return
    let cancelled = false
    const timer = setTimeout(() => {
      getDataRunner()
        .run(schema, config, PREVIEW_ROWS)
        .then(
          (result) => {
            if (cancelled) return
            setFinished((previous) => ({
              schema,
              config,
              result,
              error: null,
              version: (previous?.version ?? 0) + 1,
            }))
          },
          (error: unknown) => {
            if (cancelled || error instanceof SupersededError) return
            const message = error instanceof Error ? error.message : String(error)
            setFinished((previous) => ({
              schema,
              config,
              result: previous?.result ?? null,
              error: message,
              version: previous?.version ?? 0,
            }))
          },
        )
    }, DEBOUNCE_MS)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [schema, config, hasTables])

  if (!hasTables) return { status: 'idle', result: null, error: null, version: 0 }
  // Running until a job for exactly these inputs has finished.
  const current = finished?.schema === schema && finished.config === config
  return {
    status: !current ? 'running' : finished.error ? 'error' : 'done',
    result: finished?.result ?? null,
    error: current ? finished.error : null,
    version: finished?.version ?? 0,
  }
}
