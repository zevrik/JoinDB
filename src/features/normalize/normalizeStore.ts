import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import type { NormalizeDemoId } from '../../engine/normalize/demos'
import type { TargetForm } from '../../engine/normalize/types'

/** One of the project's tables, or a built-in demo table. */
export type NormalizeSource =
  { kind: 'project'; tableId: string } | { kind: 'demo'; id: NormalizeDemoId }

export const sourceKey = (source: NormalizeSource) =>
  source.kind === 'project' ? `table:${source.tableId}` : `demo:${source.id}`

export type NormalizeState = {
  /** Null until the user picks: the lab starts on the first table, or a demo if there is none. */
  source: NormalizeSource | null
  /** The dependencies typed for each table, by source key, so switching tables keeps them. */
  fdTexts: Record<string, string>
  target: TargetForm
  /** How many splits are shown. */
  step: number
}

export type NormalizeActions = {
  setSource: (source: NormalizeSource) => void
  setFdText: (key: string, text: string) => void
  setTarget: (target: TargetForm) => void
  setStep: (step: number) => void
}

export type NormalizeStore = NormalizeState & NormalizeActions

export function createNormalizeStore() {
  return createStore<NormalizeStore>()((set) => ({
    source: null,
    fdTexts: {},
    target: '3NF',
    step: 0,
    setSource: (source) => set({ source, step: 0 }),
    // New dependencies mean a new decomposition, so it starts again from the whole table.
    setFdText: (key, text) =>
      set((state) => ({ fdTexts: { ...state.fdTexts, [key]: text }, step: 0 })),
    setTarget: (target) => set({ target, step: 0 }),
    setStep: (step) => set({ step }),
  }))
}

/** Kept outside the component, so typed dependencies survive switching tabs. */
export const normalizeStore = createNormalizeStore()

export function useNormalizeStore<T>(selector: (state: NormalizeStore) => T): T {
  return useStore(normalizeStore, selector)
}
