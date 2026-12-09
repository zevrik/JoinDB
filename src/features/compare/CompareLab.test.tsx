// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import { parseSchemaSql } from '../../engine/schema/parseSchemaSql'
import { EMPTY_SCHEMA } from '../../engine/schema/types'
import { sequentialIds } from '../../test/ids'
import { installLayoutMocks } from '../../test/layoutMocks'
import type { CompareSettings } from '../../workers/compareProtocol'
import { runCompareJob, runScaleJob } from '../../workers/runCompareJob'
import { dataStore } from '../data'
import { indexStore } from '../index-lab'
import { schemaStore } from '../schema'
import { CompareLab } from './CompareLab'
import { compareStore, withSlots } from './compareStore'
import { SHOP_QUERIES } from './exampleQueries'

// jsdom has no Web Workers: run the real compare jobs in-process, with smaller limits to stay quick.
vi.mock('../../workers/compareWorkerClient', async () => {
  const { JobError } = await import('../../workers/jobClient')
  const settle = <R,>(response: { ok: true; result: R } | { ok: false; message: string }) =>
    response.ok ? Promise.resolve(response.result) : Promise.reject(new JobError(response.message))
  return {
    createCompareWorkerClient: () => ({
      compare: (settings: CompareSettings) =>
        settle(runCompareJob({ ...settings, id: 1, kind: 'compare', maxWork: 500_000 })),
      scale: (settings: CompareSettings) =>
        settle(
          runScaleJob({
            ...settings,
            id: 1,
            kind: 'scale',
            sizes: [25, 50, 100, 200, 400],
            stopWork: 300_000,
          }),
        ),
      dispose: () => {},
    }),
  }
})

/** The shop schema with small tables, so the cubic query still runs in a moment. */
function loadExampleSchema() {
  const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
  if (!parsed.ok) throw new Error(parsed.error.message)
  schemaStore.setState({ schema: parsed.schema })
  dataStore.getState().setRowCounts(
    parsed.schema.tables.map((table) => table.id),
    60,
  )
  return parsed.schema
}

/** The readout's number for one query, e.g. "1.6 × 10²¹". */
function readoutValue(name: string): number {
  const table = screen.getByRole('table')
  const row = within(table).getByRole('row', { name: new RegExp(`^${name}\\b`) })
  const text = within(row).getAllByRole('cell')[0]?.textContent ?? ''
  return parseCompact(text.replace(/ (projected|measured)$/, ''))
}

function parseCompact(text: string): number {
  const power = /^(?:([\d.]+) × )?10([⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/.exec(text)
  if (power) {
    const digits = [...(power[2] ?? '')].map((char) => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(char)).join('')
    return Number(power[1] ?? 1) * 10 ** Number(digits)
  }
  const unit = /^([\d.]+)([KMBT]?)$/.exec(text)
  const sizes: Record<string, number> = { '': 1, K: 1e3, M: 1e6, B: 1e9, T: 1e12 }
  return Number(unit?.[1]) * (sizes[unit?.[2] ?? ''] ?? Number.NaN)
}

describe('CompareLab', () => {
  beforeAll(installLayoutMocks)

  beforeEach(() => {
    schemaStore.setState({ schema: EMPTY_SCHEMA })
    dataStore.setState({ seed: 5, rowCounts: {}, generators: {}, selectedTableId: null })
    indexStore.setState({ indexes: [] })
    compareStore.setState(compareStore.getInitialState())
  })

  it('asks for a schema when there are no tables', () => {
    const openSchema = vi.fn()
    render(<CompareLab onOpenSchema={openSchema} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open Schema' }))
    expect(openSchema).toHaveBeenCalledOnce()
  })

  it('compares three queries, then the slider shows the slow one blow up', async () => {
    loadExampleSchema()
    render(<CompareLab />)
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Q1', 'Q2', 'Q3'])

    fireEvent.click(screen.getByRole('button', { name: 'Compare queries' }))
    const bars = await screen.findByRole('region', { name: 'Cost on the current data' })
    expect(within(bars).getByText('★ Least work')).toBeTruthy()
    expect(within(bars).getByText(/All of them return the same [\d,]+ rows\./)).toBeTruthy()
    // The comma join builds every combination first, so it does the most work.
    expect(within(bars).getByText(/Q2 does [\d,.]+× as much\./)).toBeTruthy()

    const slider = await screen.findByRole('slider')
    fireEvent.change(slider, { target: { value: '0' } })
    const small = readoutValue('Q2') / readoutValue('Q1')
    fireEvent.change(slider, { target: { value: '1000' } })
    expect(screen.getByText('Biggest table:').textContent).toContain('10,000,000 rows')
    const big = readoutValue('Q2') / readoutValue('Q1')

    // Cubic against quadratic: the gap widens about as fast as the data grows.
    expect(big / small).toBeGreaterThan(1000)
    const q2 = within(screen.getByRole('table')).getByRole('row', { name: /^Q2\b/ })
    expect(within(q2).getByText(/Over the 20M limit/)).toBeTruthy()
  })

  it('adds and removes queries, keeping each one its colour slot', () => {
    loadExampleSchema()
    render(<CompareLab />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove Q2' }))
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Q1', 'Q3'])
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '+ Add query' }))
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Q1', 'Q3', 'Q2'])
    expect(screen.getByRole('tab', { name: 'Q2' }).getAttribute('aria-selected')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: '+ Add query' }))
    fireEvent.click(screen.getByRole('button', { name: '+ Add query' }))
    expect(screen.getAllByRole('tab')).toHaveLength(5)
    expect(screen.queryByRole('button', { name: '+ Add query' })).toBeNull()
  })

  it('reports a query that fails, and still compares the rest', async () => {
    loadExampleSchema()
    compareStore.setState({
      queries: [
        { slot: 1, sql: 'SELECT * FROM orders;' },
        { slot: 2, sql: 'SELECT nope FROM orders;' },
      ],
    })
    render(<CompareLab />)
    fireEvent.click(screen.getByRole('button', { name: 'Compare queries' }))
    expect(await screen.findByText(/Q2 failed: .*Column "nope" does not exist/)).toBeTruthy()
    const bars = screen.getByRole('region', { name: 'Cost on the current data' })
    expect(within(bars).getByText('★ Least work')).toBeTruthy()
  })

  it('projects a query too big for the data, and offers smaller tables', async () => {
    const schema = loadExampleSchema()
    const ids = schema.tables.map((table) => table.id)
    dataStore.getState().setRowCounts(ids, 150)
    compareStore.setState({ queries: withSlots([SHOP_QUERIES[0], SHOP_QUERIES[1]]) })
    render(<CompareLab />)
    fireEvent.click(screen.getByRole('button', { name: 'Compare queries' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Use 100 rows per table' }))
    expect(ids.map((id) => dataStore.getState().rowCounts[id])).toEqual(ids.map(() => 100))
    // Its bars come from the Break-it measurement instead, marked as projected.
    expect(screen.getByText(/Q2 was too big to run on this data/)).toBeTruthy()
    const rowsExamined = screen.getByRole('group', { name: 'Rows examined' })
    expect(within(rowsExamined).getAllByText(/^≈ [\d,]+$/)).toHaveLength(1)
  })
})
