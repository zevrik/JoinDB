import { describe, expect, it } from 'vitest'
import type { Step } from '../../engine/query/types'
import { buildFrames } from './frames'

const scan = (table: string, rowId: number): Step => ({
  type: 'scan',
  node: `scan:${table === 'u' ? 0 : 1}`,
  table,
  rowId,
})

describe('buildFrames', () => {
  it('colours scans, matches and emits, and tracks each table’s cursor', () => {
    const steps: Step[] = [
      scan('u', 0),
      scan('p', 0),
      { type: 'match', node: 'join:1', left: 0, right: 0, rows: [0, 0] },
      { type: 'emit', node: 'project', rowId: 0, rows: [0, 0] },
    ]
    const frames = buildFrames(steps, ['u', 'p'])
    expect(frames.map((frame) => frame.marks)).toEqual([
      [{ source: 0, rowId: 0, tone: 'scanned' }],
      [{ source: 1, rowId: 0, tone: 'scanned' }],
      [
        { source: 0, rowId: 0, tone: 'matched' },
        { source: 1, rowId: 0, tone: 'matched' },
      ],
      [
        { source: 0, rowId: 0, tone: 'matched' },
        { source: 1, rowId: 0, tone: 'matched' },
      ],
    ])
    expect(frames.map((frame) => frame.cursors)).toEqual([
      [0, null],
      [0, 0],
      [0, 0],
      [0, 0],
    ])
    expect(frames.map((frame) => frame.emitted)).toEqual([0, 0, 0, 1])
  })

  it('discards an inner row the join read but did not match', () => {
    const frames = buildFrames([scan('u', 0), scan('p', 0), scan('p', 1)], ['u', 'p'])
    expect(frames[2]?.marks).toEqual([
      { source: 1, rowId: 0, tone: 'discarded' },
      { source: 1, rowId: 1, tone: 'scanned' },
    ])
  })

  it('discards the last unmatched inner row when the outer loop moves on', () => {
    const frames = buildFrames([scan('u', 0), scan('p', 2), scan('u', 1)], ['u', 'p'])
    expect(frames[2]?.marks).toEqual([
      { source: 1, rowId: 2, tone: 'discarded' },
      { source: 0, rowId: 1, tone: 'scanned' },
    ])
  })

  it('does not discard an inner row that matched', () => {
    const frames = buildFrames(
      [
        scan('u', 0),
        scan('p', 0),
        { type: 'match', node: 'join:1', left: 0, right: 0, rows: [0, 0] },
        scan('p', 1),
      ],
      ['u', 'p'],
    )
    expect(frames[3]?.marks).toEqual([{ source: 1, rowId: 1, tone: 'scanned' }])
  })

  it('shows rows failing WHERE as discarded', () => {
    const frames = buildFrames(
      [{ type: 'filter', node: 'filter:where', rowId: 0, passed: false, rows: [3, -1] }],
      ['u', 'p'],
    )
    expect(frames[0]?.marks).toEqual([{ source: 0, rowId: 3, tone: 'discarded' }])
  })
})
