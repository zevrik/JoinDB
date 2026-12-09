import { describe, expect, it } from 'vitest'
import type { ScalePoint } from '../../engine/query/costProjection'
import type { QueryOutcome } from '../../workers/compareProtocol'
import { buildChartModel, CHART, ENGINE_LIMIT } from './chartModel'
import { cheapest, compareRows, sameRows, timesMore } from './compareMath'
import { freeSlot, withSlots } from './compareStore'

const ok = (work: number, fingerprint = 'same'): QueryOutcome => ({
  ok: true,
  cost: { rowsExamined: work, comparisons: 0, rowsEmitted: 1 },
  steps: work,
  rowCount: 1,
  fingerprint,
  usedIndexes: [],
  durationMs: 1,
})
const failed: QueryOutcome = { ok: false, message: 'no such column', line: 1, tooBig: false }

describe('picking the winner', () => {
  it('finds the cheapest, with ties', () => {
    expect(cheapest([5, 2, null, 2])).toEqual([1, 3])
    expect(cheapest([null])).toEqual([])
  })

  it('marks the query that did the least work, skipping failed ones', () => {
    const rows = compareRows(withSlots(['a', 'b', 'c']), [ok(900), failed, ok(30)], undefined, 100)
    expect(rows.map((row) => row.winner)).toEqual([false, false, true])
    expect(rows[1]?.sample).toBeNull()
  })

  it('projects the cost of a query too big to run on this data', () => {
    const tooBig: QueryOutcome = { ok: false, message: 'too much', line: null, tooBig: true }
    const series = [
      { points: grow(1, [10, 20]), stopped: null },
      { points: grow(3, [10, 20]), stopped: 'Measured up to 20 rows' },
    ]
    const rows = compareRows(withSlots(['a', 'b']), [ok(100), tooBig], series, 100)
    expect(rows[1]).toMatchObject({ projected: true, winner: false })
    expect(rows[1]?.sample?.work).toBe(1_000_000)
    expect(rows[0]).toMatchObject({ projected: false, winner: true })
  })

  it('says whether the queries agree', () => {
    expect(sameRows([ok(1), ok(2)])).toBe(true)
    expect(sameRows([ok(1), ok(2, 'other')])).toBe(false)
    expect(sameRows([ok(1), failed])).toBeNull()
  })

  it('describes how much more a query costs', () => {
    expect(timesMore(100, 100)).toBeNull()
    expect(timesMore(250, 100)).toBe('2.5×')
    expect(timesMore(1_234_000, 100)).toBe('12,340×')
  })
})

describe('query slots', () => {
  it('reuses the lowest free slot, so colours stay with their query', () => {
    expect(
      freeSlot([
        { slot: 1, sql: '' },
        { slot: 3, sql: '' },
      ]),
    ).toBe(2)
    expect(freeSlot(withSlots(['', '', '', '', '']))).toBeNull()
  })
})

const grow = (k: number, sizes: number[]): ScalePoint[] =>
  sizes.map((rows) => {
    const work = rows ** k
    return { rows, cost: { work, steps: work, rowsExamined: work, comparisons: 0 } }
  })

describe('buildChartModel', () => {
  const inputs = [
    { slot: 1, series: { points: grow(2, [25, 50, 100, 200]), stopped: null } },
    { slot: 2, series: { points: grow(3, [25, 50]), stopped: 'Measured up to 50 rows' } },
  ]

  it('draws real runs solid and the rest dashed up to ten million rows', () => {
    const model = buildChartModel(inputs, 'work')
    const [quadratic, cubic] = model.lines
    expect(quadratic?.measured.split('L')).toHaveLength(4)
    expect(cubic?.projected).toMatch(/^M[\d.]+ [\d.]+ L[\d.]+ [\d.]+$/)
    // 50³ · (10M / 50)³ = 10²¹: the y axis reaches it.
    expect(model.yDomain[1]).toBe(1e21)
    expect(model.x.map(10_000_000)).toBeCloseTo(CHART.width - CHART.right)
  })

  it('marks the engine limit only on the work chart', () => {
    const work = buildChartModel(inputs, 'work')
    expect(work.limitY).toBeCloseTo(work.y.map(ENGINE_LIMIT), 0)
    expect(buildChartModel(inputs, 'steps').limitY).toBeNull()
  })
})
