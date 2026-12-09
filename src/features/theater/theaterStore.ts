import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import type { JoinAlgorithm } from '../../engine/query/types'
import type { QueryJobResult } from '../../workers/queryProtocol'

export type QueryError = { message: string; line: number | null }

export type TheaterState = {
  /** The query being edited. Null until the user types: the theater suggests one from the schema. */
  sql: string | null
  status: 'idle' | 'running' | 'done' | 'error'
  /** The SQL of the latest run, so changing an index can run it again. */
  ranSql: string | null
  result: QueryJobResult | null
  /** False for a run caused by an index change: it opens on its final counts, not at step 1. */
  autoplay: boolean
  error: QueryError | null
  /** Goes up with every finished run, so playback restarts. */
  runId: number
  /** Goes up with every failed run, so the editor flashes the error line again. */
  errorId: number
  /** The last run whose playback has started, so coming back to the tab does not replay it. */
  playedRunId: number
  /** How joins pair rows in the next run. */
  joinAlgorithm: JoinAlgorithm
}

export type TheaterActions = {
  setSql: (sql: string) => void
  started: (sql: string) => void
  finished: (result: QueryJobResult, autoplay: boolean) => void
  failed: (error: QueryError) => void
  markPlayed: (runId: number) => void
  setJoinAlgorithm: (algorithm: JoinAlgorithm) => void
}

export type TheaterStore = TheaterState & TheaterActions

export function createTheaterStore() {
  return createStore<TheaterStore>()((set) => ({
    sql: null,
    status: 'idle',
    ranSql: null,
    result: null,
    autoplay: true,
    error: null,
    runId: 0,
    errorId: 0,
    playedRunId: 0,
    joinAlgorithm: 'nested',
    setSql: (sql) => set({ sql }),
    started: (sql) => set({ status: 'running', ranSql: sql, error: null }),
    finished: (result, autoplay) =>
      set((state) => ({ status: 'done', result, autoplay, error: null, runId: state.runId + 1 })),
    failed: (error) => set((state) => ({ status: 'error', error, errorId: state.errorId + 1 })),
    markPlayed: (runId) => set({ playedRunId: runId }),
    setJoinAlgorithm: (joinAlgorithm) => set({ joinAlgorithm }),
  }))
}

/** Kept outside the component, so the query and its run survive switching tabs. */
export const theaterStore = createTheaterStore()

export function useTheaterStore<T>(selector: (state: TheaterStore) => T): T {
  return useStore(theaterStore, selector)
}
