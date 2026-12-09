import type { Step } from '../../engine/query/types'

/** The one colour language: scanned, matched, discarded (AGENTS.md section 7). */
export type RowTone = 'scanned' | 'matched' | 'discarded'

export type RowMark = { source: number; rowId: number; tone: RowTone }

/** What the stage shows after a step has run. Derived only from the engine's real steps. */
export type Frame = {
  step: Step
  /** Rows to colour in this frame. */
  marks: RowMark[]
  /** The row each source read last, or null before its first read. */
  cursors: (number | null)[]
  /** Result rows emitted so far. */
  emitted: number
}

/**
 * Turns the step log into frames, one per step. A joined table's row that was read but never
 * matched is shown as discarded as soon as the loop moves past it.
 */
export function buildFrames(steps: readonly Step[], aliases: readonly string[]): Frame[] {
  const sourceOf = new Map(aliases.map((alias, index) => [alias, index]))
  const cursors: (number | null)[] = aliases.map(() => null)
  // Rows of joined tables that were read but not (yet) matched.
  const unmatched: (number | null)[] = aliases.map(() => null)
  let emitted = 0

  return steps.map((step) => {
    const marks: RowMark[] = []
    const markRows = (rows: readonly number[], tone: RowTone) =>
      rows.forEach((rowId, source) => {
        if (rowId >= 0) marks.push({ source, rowId, tone })
      })

    switch (step.type) {
      case 'scan': {
        const source = sourceOf.get(step.table) ?? -1
        // Reading a row at this level ends the inner loops below it.
        for (let level = Math.max(source, 1); level < unmatched.length; level += 1) {
          const rowId = unmatched[level]
          if (rowId !== null && rowId !== undefined)
            marks.push({ source: level, rowId, tone: 'discarded' })
          unmatched[level] = null
        }
        if (source >= 0) {
          cursors[source] = step.rowId
          if (source > 0) unmatched[source] = step.rowId
          marks.push({ source, rowId: step.rowId, tone: 'scanned' })
        }
        break
      }
      case 'match': {
        const level = Number(step.node.split(':')[1] ?? -1)
        if (level >= 0) unmatched[level] = null
        markRows(step.rows, 'matched')
        break
      }
      case 'filter':
        markRows(step.rows, step.passed ? 'matched' : 'discarded')
        break
      case 'emit':
        emitted += 1
        markRows(step.rows, 'matched')
        break
      case 'build': {
        // A hash join reads its table once, into the hash table: no inner loop to end.
        const source = sourceOf.get(step.table) ?? -1
        if (source >= 0) {
          cursors[source] = step.rowId
          marks.push({ source, rowId: step.rowId, tone: 'scanned' })
        }
        break
      }
      case 'probe':
      case 'sort':
        break
    }
    return { step, marks, cursors: [...cursors], emitted }
  })
}
