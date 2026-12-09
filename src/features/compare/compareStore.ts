import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import type { CostMetric } from '../../engine/query/costProjection'
import type { CompareResult, ScaleResult } from '../../workers/compareProtocol'

export const MIN_QUERIES = 2
export const MAX_QUERIES = 5

/**
 * One query in the comparison. `slot` (1 to 5) is its name and its colour, and stays the same when
 * other queries are removed: colour follows the query, never its position.
 */
export type CompareQuery = { slot: number; sql: string }

type Status = 'idle' | 'running' | 'done' | 'error'

export type CompareState = {
  /** Null until the user edits: the lab suggests queries from the schema. */
  queries: CompareQuery[] | null
  activeSlot: number
  status: Status
  /** The queries of the latest run, in the same order as its outcomes. */
  ran: CompareQuery[]
  result: CompareResult | null
  scaleStatus: Status
  scale: ScaleResult | null
  error: string | null
  /** The Break-it slider: the biggest table's row count. */
  rows: number
  metric: CostMetric
  /** Goes up with every finished comparison, so the bars grow again. */
  runId: number
}

export type CompareActions = {
  setQueries: (queries: CompareQuery[], activeSlot?: number) => void
  setActiveSlot: (slot: number) => void
  started: (queries: CompareQuery[]) => void
  finished: (result: CompareResult) => void
  failed: (message: string) => void
  scaleFinished: (scale: ScaleResult) => void
  scaleFailed: (message: string) => void
  setRows: (rows: number) => void
  setMetric: (metric: CostMetric) => void
}

export type CompareStore = CompareState & CompareActions

export function createCompareStore() {
  return createStore<CompareStore>()((set) => ({
    queries: null,
    activeSlot: 1,
    status: 'idle',
    ran: [],
    result: null,
    scaleStatus: 'idle',
    scale: null,
    error: null,
    rows: 10_000,
    metric: 'work',
    runId: 0,
    setQueries: (queries, activeSlot) =>
      set((state) => ({ queries, activeSlot: activeSlot ?? state.activeSlot })),
    setActiveSlot: (activeSlot) => set({ activeSlot }),
    started: (queries) =>
      set({ status: 'running', scaleStatus: 'running', ran: queries, scale: null, error: null }),
    finished: (result) =>
      set((state) => ({ status: 'done', result, error: null, runId: state.runId + 1 })),
    failed: (error) => set({ status: 'error', scaleStatus: 'idle', error }),
    scaleFinished: (scale) => set({ scaleStatus: 'done', scale }),
    scaleFailed: (error) => set({ scaleStatus: 'error', error }),
    setRows: (rows) => set({ rows }),
    setMetric: (metric) => set({ metric }),
  }))
}

/** Kept outside the component, so the queries and their results survive switching tabs. */
export const compareStore = createCompareStore()

export function useCompareStore<T>(selector: (state: CompareStore) => T): T {
  return useStore(compareStore, selector)
}

/** Queries with slots, from plain SQL. */
export function withSlots(sqls: readonly string[]): CompareQuery[] {
  return sqls.slice(0, MAX_QUERIES).map((sql, index) => ({ slot: index + 1, sql }))
}

/** The lowest slot no query uses, or null when all five are taken. */
export function freeSlot(queries: readonly CompareQuery[]): number | null {
  for (let slot = 1; slot <= MAX_QUERIES; slot += 1) {
    if (!queries.some((query) => query.slot === slot)) return slot
  }
  return null
}
