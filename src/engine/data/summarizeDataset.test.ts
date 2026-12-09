import { describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { EXAMPLE_SCHEMA_SQL } from '../schema/exampleSchema'
import { parseSchemaSql } from '../schema/parseSchemaSql'
import { generateDataset } from './generateDataset'
import { summarizeColumn, summarizeDataset } from './summarizeDataset'

describe('summarizeColumn', () => {
  it('shows the most common values and counts the rest', () => {
    const values = ['a', 'a', 'a', 'b', 'b', 'c', null]
    const summary = summarizeColumn('c1', 'pick', values)
    expect(summary).toMatchObject({ distinct: 3, nulls: 1 })
    expect(summary.distribution).toEqual({
      kind: 'top',
      bars: [
        { label: 'a', count: 3 },
        { label: 'b', count: 2 },
        { label: 'c', count: 1 },
      ],
      other: 0,
    })
  })

  it('keeps 1 and "1" apart', () => {
    expect(summarizeColumn('c1', 'pick', [1, '1', 1]).distinct).toBe(2)
  })

  it('reports a column where every value differs as unique', () => {
    expect(summarizeColumn('c1', 'sequence', [1, 2, 3]).distribution).toEqual({ kind: 'unique' })
  })

  it('draws one bar per value for a small numeric range', () => {
    const summary = summarizeColumn('c1', 'number', [3, 1, 1, 5, 3, 3])
    expect(summary.distribution).toEqual({
      kind: 'histogram',
      bars: [
        { label: '1', count: 2 },
        { label: '3', count: 3 },
        { label: '5', count: 1 },
      ],
      min: '1',
      max: '5',
    })
  })

  it('bins a wide numeric range into 12 bars that add up to the row count', () => {
    const values = Array.from({ length: 1000 }, (_, i) => i % 500)
    const summary = summarizeColumn('c1', 'number', values)
    if (summary.distribution.kind !== 'histogram') throw new Error('expected a histogram')
    expect(summary.distribution.bars).toHaveLength(12)
    expect(summary.distribution.bars.reduce((sum, bar) => sum + bar.count, 0)).toBe(1000)
    expect(summary.distribution).toMatchObject({ min: '0', max: '499' })
  })

  it('bins dates by day', () => {
    const summary = summarizeColumn('c1', 'date', ['2024-01-01', '2024-01-01', '2024-01-03'])
    expect(summary.distribution).toMatchObject({
      kind: 'histogram',
      min: '2024-01-01',
      max: '2024-01-03',
    })
  })
})

describe('summarizeDataset', () => {
  it('returns preview rows in column order and a summary for every column', () => {
    const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
    if (!parsed.ok) throw new Error(parsed.error.message)
    const config = { seed: 1, rowCounts: {}, generators: {} }
    const { dataset } = generateDataset(parsed.schema, config)

    const summary = summarizeDataset(parsed.schema, config, dataset, 20)

    expect(summary.totalRows).toBe(5000)
    const customers = summary.tables[0]
    expect(customers?.name).toBe('customers')
    expect(customers?.preview).toHaveLength(20)
    expect(customers?.preview[0]).toHaveLength(4)
    expect(customers?.preview[0]?.[0]).toBe(1)
    expect(customers?.columns.map((column) => column.generator)).toEqual([
      'sequence',
      'fake',
      'fake',
      'date',
    ])
  })
})
