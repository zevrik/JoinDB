import type { Value } from '../../engine/data/types'
import type { Cost, Step } from '../../engine/query/types'
import type { QueryJobResult, SourceSnapshot } from '../../workers/queryProtocol'
import type { Frame, RowTone } from './frames'

/** How many recent steps keep their colour on the stage, so a discarded row fades and stays. */
const TONE_MEMORY = 12

const ZERO_COST: Cost = { rowsExamined: 0, comparisons: 0, rowsEmitted: 0 }

export type StageView = {
  /** The step that just ran, or null before the first step and at the end. */
  step: Step | null
  /** Per source: the latest colour of each recently touched row. */
  tones: Map<number, RowTone>[]
  /** Per source: the rows the current step touched. */
  current: Set<number>[]
  cursors: (number | null)[]
  /** Result rows sent so far. */
  emitted: number
  cost: Cost
  finished: boolean
  /** The end was reached by skipping the steps that were not recorded. */
  fastForwarded: boolean
}

/**
 * Positions on the timeline: one per recorded step, plus one more for a run too long to record,
 * whose last position jumps to the final counts.
 */
export function timelineLength(result: QueryJobResult): number {
  return result.steps.length + (result.truncated ? 1 : 0)
}

/** What the stage shows after `position` steps. */
export function stageAt(
  result: QueryJobResult,
  frames: readonly Frame[],
  position: number,
): StageView {
  const sourceCount = result.sources.length
  const tones = Array.from({ length: sourceCount }, () => new Map<number, RowTone>())
  const current = Array.from({ length: sourceCount }, () => new Set<number>())
  const total = timelineLength(result)

  if (result.truncated && position >= total) {
    return {
      step: null,
      tones,
      current,
      cursors: result.sources.map(() => null),
      emitted: result.rowCount,
      cost: result.cost,
      finished: true,
      fastForwarded: true,
    }
  }

  const frame = position > 0 ? frames[position - 1] : undefined
  for (let index = position - 1; index >= Math.max(0, position - TONE_MEMORY); index -= 1) {
    for (const mark of frames[index]?.marks ?? []) {
      const sourceTones = tones[mark.source]
      if (sourceTones && !sourceTones.has(mark.rowId)) sourceTones.set(mark.rowId, mark.tone)
      if (index === position - 1) current[mark.source]?.add(mark.rowId)
    }
  }

  const finished = position >= total && total > 0
  return {
    step: frame?.step ?? null,
    tones,
    current,
    cursors: frame?.cursors ?? result.sources.map(() => null),
    emitted: frame?.emitted ?? 0,
    // The last snapshot is taken before the final bookkeeping; the totals are exact.
    cost: finished ? result.cost : (result.costs[position - 1] ?? ZERO_COST),
    finished,
    fastForwarded: false,
  }
}

export type WindowEntry =
  { kind: 'row'; rowId: number; values: Value[] } | { kind: 'gap'; after: number }

/**
 * Up to `size` of the snapshot's rows around the cursor, with a gap marker wherever row ids skip,
 * so the reader knows rows were left out.
 */
export function rowWindow(
  snapshot: SourceSnapshot,
  cursor: number | null,
  size: number,
): WindowEntry[] {
  const { rows } = snapshot
  const at =
    cursor === null
      ? 0
      : Math.max(
          0,
          rows.findIndex(([rowId]) => rowId === cursor),
        )
  const start = Math.max(0, Math.min(at - Math.floor(size / 3), rows.length - size))
  const entries: WindowEntry[] = []
  let previous: number | null = null
  for (const [rowId, values] of rows.slice(start, start + size)) {
    if (previous !== null && rowId !== previous + 1) entries.push({ kind: 'gap', after: previous })
    entries.push({ kind: 'row', rowId, values })
    previous = rowId
  }
  return entries
}
