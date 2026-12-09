import { describe, expect, it } from 'vitest'
import type { SourceSnapshot } from '../../workers/queryProtocol'
import { describeStep } from './describeStep'

const sources: SourceSnapshot[] = ['c', 'o'].map((alias) => ({
  alias,
  table: alias,
  tableId: alias,
  columns: [],
  rowCount: 0,
  rows: [],
}))

describe('describeStep', () => {
  it('numbers rows from 1, like the stage', () => {
    expect(describeStep({ type: 'scan', node: 'scan:0', table: 'c', rowId: 0 }, sources)).toBe(
      'Read c #1',
    )
  })

  it('names the rows a join paired, and a LEFT JOIN miss', () => {
    expect(
      describeStep({ type: 'match', node: 'join:1', left: 0, right: 4, rows: [2, 4] }, sources),
    ).toBe('ON matched c #3 + o #5')
    expect(
      describeStep({ type: 'match', node: 'join:1', left: 0, right: -1, rows: [2, -1] }, sources),
    ).toBe('No match, so LEFT JOIN keeps c #3 + no o row')
  })

  it('says which filter dropped a row', () => {
    expect(
      describeStep(
        { type: 'filter', node: 'filter:where', rowId: 0, passed: false, rows: [0, 1] },
        sources,
      ),
    ).toBe('WHERE dropped c #1 + o #2')
  })
})
