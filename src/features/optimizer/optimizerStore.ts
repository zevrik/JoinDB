import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import type { OptimizeResult } from '../../workers/optimizeProtocol'

export type OptimizeError = { message: string; line: number | null }

export type OptimizerState = {
  /** Null until the user types: the lab suggests a slow query from the schema. */
  sql: string | null
  status: 'idle' | 'running' | 'done' | 'error'
  /** The SQL the latest result is for. */
  ranSql: string | null
  result: OptimizeResult | null
  error: OptimizeError | null
  /** Goes up with every failed run, so the editor flashes the error line again. */
  errorId: number
  /** Goes up with every finished run, so the cost bars grow again. */
  runId: number
}

export type OptimizerActions = {
  setSql: (sql: string) => void
  started: (sql: string) => void
  finished: (result: OptimizeResult) => void
  failed: (error: OptimizeError) => void
}

export type OptimizerStore = OptimizerState & OptimizerActions

export function createOptimizerStore() {
  return createStore<OptimizerStore>()((set) => ({
    sql: null,
    status: 'idle',
    ranSql: null,
    result: null,
    error: null,
    errorId: 0,
    runId: 0,
    setSql: (sql) => set({ sql }),
    started: (sql) => set({ status: 'running', ranSql: sql, error: null }),
    finished: (result) =>
      set((state) => ({ status: 'done', result, error: null, runId: state.runId + 1 })),
    failed: (error) =>
      set((state) => ({ status: 'error', result: null, error, errorId: state.errorId + 1 })),
  }))
}

/** Kept outside the component, so the query and its suggestions survive switching tabs. */
export const optimizerStore = createOptimizerStore()

export function useOptimizerStore<T>(selector: (state: OptimizerStore) => T): T {
  return useStore(optimizerStore, selector)
}
