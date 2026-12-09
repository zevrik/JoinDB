import { describe, expect, it } from 'vitest'
import type { Step } from '../../engine/query/types'
import type { QueryJobResult, SourceSnapshot } from '../../workers/queryProtocol'
import { buildFrames } from './frames'
import { rowWindow, stageAt, timelineLength } from './stageView'

const steps: Step[] = [
  { type: 'scan', node: 'scan:0', table: 'u', rowId: 0 },
  { type: 'filter', node: 'filter:where', rowId: 0, passed: false, rows: [0] },
  { type: 'scan', node: 'scan:0', table: 'u', rowId: 1 },
  { type: 'filter', node: 'filter:where', rowId: 1, passed: true, rows: [1] },
  { type: 'emit', node: 'project', rowId: 0, rows: [1] },
]

function result(overrides: Partial<QueryJobResult> = {}): QueryJobResult {
  return {
    columns: ['id'],
    rows: [[1]],
    rowCount: 1,
    steps,
    costs: steps.map((_, index) => ({
      rowsExamined: index < 2 ? 1 : 2,
      comparisons: index < 1 ? 0 : index < 3 ? 1 : 2,
      rowsEmitted: index === 4 ? 1 : 0,
    })),
    totalSteps: steps.length,
    truncated: false,
    cost: { rowsExamined: 2, comparisons: 2, rowsEmitted: 1 },
    plan: [],
    nodeStats: {},
    baseline: null,
    indexes: [],
    sources: [
      { alias: 'u', table: 'users', tableId: 't1', columns: ['id'], rowCount: 2, rows: [] },
    ],
    joinAlgorithm: 'nested',
    durationMs: 1,
    ...overrides,
  }
}

describe('stageAt', () => {
  const frames = buildFrames(steps, ['u'])

  it('starts empty, before the first step', () => {
    const view = stageAt(result(), frames, 0)
    expect(view.step).toBeNull()
    expect(view.cost).toEqual({ rowsExamined: 0, comparisons: 0, rowsEmitted: 0 })
    expect(view.cursors).toEqual([null])
    expect(view.finished).toBe(false)
  })

  it('keeps recent colours, so a row that failed the filter stays faded', () => {
    const view = stageAt(result(), frames, 3)
    expect(view.step).toBe(steps[2])
    expect(view.tones[0]).toEqual(
      new Map([
        [1, 'scanned'],
        [0, 'discarded'],
      ]),
    )
    expect(view.current[0]).toEqual(new Set([1]))
    expect(view.cursors).toEqual([1])
    expect(view.cost).toEqual({ rowsExamined: 2, comparisons: 1, rowsEmitted: 0 })
  })

  it('ends on the exact totals', () => {
    const view = stageAt(result(), frames, steps.length)
    expect(view.finished).toBe(true)
    expect(view.fastForwarded).toBe(false)
    expect(view.emitted).toBe(1)
    expect(view.cost).toEqual(result().cost)
  })

  it('adds a last position that fast-forwards a truncated run', () => {
    const long = result({
      truncated: true,
      totalSteps: 9000,
      rowCount: 40,
      cost: { rowsExamined: 500, comparisons: 8000, rowsEmitted: 40 },
    })
    expect(timelineLength(long)).toBe(steps.length + 1)
    expect(stageAt(long, frames, steps.length).finished).toBe(false)
    const end = stageAt(long, frames, steps.length + 1)
    expect(end).toMatchObject({ finished: true, fastForwarded: true, emitted: 40, step: null })
    expect(end.cost).toEqual(long.cost)
  })
})

describe('rowWindow', () => {
  const snapshot: SourceSnapshot = {
    alias: 't',
    table: 't',
    tableId: 't',
    columns: ['id'],
    rowCount: 100,
    rows: [0, 1, 2, 3, 4, 50, 51, 52].map((rowId) => [rowId, [rowId]]),
  }

  it('starts at the top before any row is read', () => {
    expect(rowWindow(snapshot, null, 3)).toEqual([
      { kind: 'row', rowId: 0, values: [0] },
      { kind: 'row', rowId: 1, values: [1] },
      { kind: 'row', rowId: 2, values: [2] },
    ])
  })

  it('follows the cursor and marks skipped row ids', () => {
    const entries = rowWindow(snapshot, 50, 4)
    expect(entries.map((entry) => (entry.kind === 'row' ? entry.rowId : 'gap'))).toEqual([
      4,
      'gap',
      50,
      51,
      52,
    ])
  })
})
