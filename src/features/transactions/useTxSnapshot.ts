import { useMemo } from 'react'
import { DEMO_TABLE, TX_DEMOS, demoCommands, type TxDemo } from '../../engine/tx/demos'
import { simulate } from '../../engine/tx/simulator'
import type { TxSnapshot } from '../../engine/tx/types'
import { useTxStore } from './txStore'

export type TxView = { snapshot: TxSnapshot; demo: TxDemo | null }

/**
 * The playground as it stands: every command replayed from the starting tables. The tables are
 * tiny, so replaying is cheaper than keeping a live simulator in sync with undo and reset.
 */
export function useTxSnapshot(): TxView {
  const mode = useTxStore((s) => s.mode)
  const commands = useTxStore((s) => s.commands)
  const tables = useTxStore((s) => s.tables)
  const demoLevel = useTxStore((s) => s.demoLevel)
  const demoStep = useTxStore((s) => s.demoStep)

  return useMemo(() => {
    const demo = TX_DEMOS.find((candidate) => candidate.id === mode) ?? null
    if (demo) {
      return {
        demo,
        snapshot: simulate([DEMO_TABLE], demoCommands(demo, demoLevel, demoStep), demoLevel),
      }
    }
    return { demo: null, snapshot: simulate(tables ?? [], commands) }
  }, [mode, commands, tables, demoLevel, demoStep])
}
