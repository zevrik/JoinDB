import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import type { TxDemoId } from '../../engine/tx/demos'
import type { IsolationLevel, SessionId, TxCommand, TxTableInput } from '../../engine/tx/types'

/** Free play on the project's tables, or one of the built-in demos. */
export type TxMode = 'free' | TxDemoId

type TablesStatus = 'idle' | 'loading' | 'ready' | 'error'

export type TxState = {
  mode: TxMode
  /** Everything run in free play, in order. The snapshot is replayed from these. */
  commands: TxCommand[]
  drafts: Record<SessionId, string>
  demoLevel: IsolationLevel
  /** How many demo steps have been played. */
  demoStep: number
  tables: TxTableInput[] | null
  tablesStatus: TablesStatus
  tablesError: string | null
  /** The schema and data settings the tables were built from, to know when they are stale. */
  tablesKey: string | null
}

export type TxActions = {
  setMode: (mode: TxMode) => void
  setDraft: (session: SessionId, sql: string) => void
  /** Runs the session's draft in free play. */
  run: (session: SessionId) => void
  setLevel: (session: SessionId, level: IsolationLevel) => void
  setDemoLevel: (level: IsolationLevel) => void
  setDemoStep: (step: number) => void
  /** Starts over: clears free play's history or rewinds the demo. */
  reset: () => void
  tablesLoading: (key: string) => void
  tablesReady: (key: string, tables: TxTableInput[]) => void
  tablesFailed: (message: string) => void
}

export type TxStore = TxState & TxActions

export const STARTER_DRAFTS: Record<SessionId, string> = {
  A: 'BEGIN;\n',
  B: 'BEGIN;\n',
}

const INITIAL_TX_STATE: TxState = {
  mode: 'free',
  commands: [],
  drafts: STARTER_DRAFTS,
  demoLevel: 'read-committed',
  demoStep: 0,
  tables: null,
  tablesStatus: 'idle',
  tablesError: null,
  tablesKey: null,
}

export function createTxStore() {
  return createStore<TxStore>()((set, get) => ({
    ...INITIAL_TX_STATE,
    setMode: (mode) => set({ mode, demoStep: 0 }),
    setDraft: (session, sql) => set((state) => ({ drafts: { ...state.drafts, [session]: sql } })),
    run: (session) => {
      const sql = get().drafts[session]
      if (sql.trim() === '') return
      set((state) => ({ commands: [...state.commands, { kind: 'run', session, sql }] }))
    },
    setLevel: (session, level) =>
      set((state) => ({ commands: [...state.commands, { kind: 'level', session, level }] })),
    setDemoLevel: (demoLevel) => set({ demoLevel, demoStep: 0 }),
    setDemoStep: (demoStep) => set({ demoStep }),
    reset: () => set((state) => (state.mode === 'free' ? { commands: [] } : { demoStep: 0 })),
    tablesLoading: (tablesKey) => set({ tablesStatus: 'loading', tablesError: null, tablesKey }),
    // New tables mean the old history no longer applies to them.
    tablesReady: (tablesKey, tables) =>
      set({ tables, tablesKey, tablesStatus: 'ready', tablesError: null, commands: [] }),
    tablesFailed: (tablesError) => set({ tablesStatus: 'error', tablesError }),
  }))
}

/** Kept outside the component, so a session survives switching tabs. */
export const txStore = createTxStore()

export function useTxStore<T>(selector: (state: TxStore) => T): T {
  return useStore(txStore, selector)
}
