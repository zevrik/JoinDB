import { useMemo } from 'react'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { clampRowCount } from '../../engine/data/defaults'
import { MAX_SEED, type DataConfig, type GeneratorSpec } from '../../engine/data/types'

/** Only settings live here, never rows: the seed regenerates the same rows every time. */
export type DataState = {
  seed: number
  /** Rows per table, keyed by table id. Missing tables use the default count. */
  rowCounts: Record<string, number>
  /** Generator overrides, keyed by column id. Missing columns use a guessed generator. */
  generators: Record<string, GeneratorSpec>
  selectedTableId: string | null
}

export type DataActions = {
  setSeed: (seed: number) => void
  newSeed: () => void
  setRowCount: (tableId: string, count: number) => void
  /** Sets the same row count on several tables at once. */
  setRowCounts: (tableIds: readonly string[], count: number) => void
  setGenerator: (columnId: string, spec: GeneratorSpec) => void
  selectTable: (tableId: string) => void
}

export type DataStore = DataState & DataActions

export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1
}

export function clampSeed(seed: number): number {
  if (!Number.isFinite(seed)) return 0
  return Math.min(MAX_SEED, Math.max(0, Math.trunc(seed)))
}

export function createDataStore(nextSeed: () => number = randomSeed) {
  return createStore<DataStore>()((set) => ({
    seed: clampSeed(nextSeed()),
    rowCounts: {},
    generators: {},
    selectedTableId: null,

    setSeed: (seed) => set({ seed: clampSeed(seed) }),
    newSeed: () => set({ seed: clampSeed(nextSeed()) }),
    setRowCount: (tableId, count) =>
      set((state) => ({ rowCounts: { ...state.rowCounts, [tableId]: clampRowCount(count) } })),
    setRowCounts: (tableIds, count) =>
      set((state) => ({
        rowCounts: {
          ...state.rowCounts,
          ...Object.fromEntries(tableIds.map((id) => [id, clampRowCount(count)])),
        },
      })),
    setGenerator: (columnId, spec) =>
      set((state) => ({ generators: { ...state.generators, [columnId]: spec } })),
    selectTable: (tableId) => set({ selectedTableId: tableId }),
  }))
}

/** The app-wide Data Forge store. Tests create their own with `createDataStore`. */
export const dataStore = createDataStore()

export function useDataStore<T>(selector: (state: DataStore) => T): T {
  return useStore(dataStore, selector)
}

/** The settings that regenerate the current dataset, stable between renders while unchanged. */
export function useDataConfig(): DataConfig {
  const seed = useDataStore((s) => s.seed)
  const rowCounts = useDataStore((s) => s.rowCounts)
  const generators = useDataStore((s) => s.generators)
  return useMemo(() => ({ seed, rowCounts, generators }), [seed, rowCounts, generators])
}
