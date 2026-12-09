import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { sameIndex, type IndexDef } from '../../engine/index/types'

export type IndexState = {
  /** The indexes that exist, in the order they were added. Like the seed, they are settings. */
  indexes: IndexDef[]
}

export type IndexActions = {
  addIndex: (index: IndexDef) => void
  removeIndex: (index: IndexDef) => void
}

export type IndexStore = IndexState & IndexActions

export function createIndexStore() {
  return createStore<IndexStore>()((set) => ({
    indexes: [],
    addIndex: (index) =>
      set((state) =>
        state.indexes.some((existing) => sameIndex(existing, index))
          ? state
          : { indexes: [...state.indexes, index] },
      ),
    removeIndex: (index) =>
      set((state) => ({
        indexes: state.indexes.filter((existing) => !sameIndex(existing, index)),
      })),
  }))
}

export const indexStore = createIndexStore()

export function useIndexStore<T>(selector: (state: IndexStore) => T): T {
  return useStore(indexStore, selector)
}
