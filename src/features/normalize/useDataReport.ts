import { useEffect, useMemo, useState } from 'react'
import type { DataConfig } from '../../engine/data/types'
import { reportOnData, type DataReport } from '../../engine/normalize/report'
import type { Schema } from '../../engine/schema/types'
import { SupersededError } from '../../workers/jobClient'
import {
  createNormalizeWorkerClient,
  type NormalizeJobRunner,
} from '../../workers/normalizeWorkerClient'
import type { NormalizationView } from './useNormalization'

/** Waits for typing to pause before re-checking a large table. */
const DEBOUNCE_MS = 300

let runner: NormalizeJobRunner | null = null

export type DataReportState = {
  /** The latest report for this table; kept on screen while a newer check runs. */
  report: DataReport | null
  /** True while the report shown is older than the dependencies typed. */
  checking: boolean
  error: string | null
}

type ProjectResult = {
  key: string
  source: string
  report: DataReport | null
  error: string | null
}

/**
 * What the rows say about the dependencies and splits. Demo tables are a handful of rows, checked
 * right here; project tables are generated and checked in the worker.
 */
export function useDataReport(
  view: NormalizationView,
  schema: Schema,
  config: DataConfig,
): DataReportState {
  const splits = useMemo(
    () => view.steps.map((step) => step.after.map((relation) => [...relation.attributes])),
    [view.steps],
  )
  const requestKey = JSON.stringify([view.key, view.fds, splits])
  const demoReport = useMemo(
    () => (view.demo ? reportOnData(view.demo.table, view.fds, splits) : null),
    [view.demo, view.fds, splits],
  )
  const [result, setResult] = useState<ProjectResult>({
    key: '',
    source: '',
    report: null,
    error: null,
  })

  const tableId = view.source.kind === 'project' ? view.source.tableId : null
  useEffect(() => {
    if (!tableId) return
    const timer = setTimeout(() => {
      runner ??= createNormalizeWorkerClient()
      runner.run({ schema, config, tableId, fds: view.fds, splits }).then(
        (report) => setResult({ key: requestKey, source: view.key, report, error: null }),
        (error: unknown) => {
          if (error instanceof SupersededError) return
          const message = error instanceof Error ? error.message : String(error)
          setResult({ key: requestKey, source: view.key, report: null, error: message })
        },
      )
    }, DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [tableId, schema, config, view.fds, view.key, splits, requestKey])

  if (demoReport) return { report: demoReport, checking: false, error: null }
  // Another table's report would be misleading, so only this table's is kept while checking.
  const sameTable = result.source === view.key
  return {
    report: sameTable ? result.report : null,
    checking: result.key !== requestKey,
    error: result.key === requestKey ? result.error : null,
  }
}
