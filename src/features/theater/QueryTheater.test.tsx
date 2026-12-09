// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DataConfig } from '../../engine/data/types'
import type { IndexDef } from '../../engine/index/types'
import type { JoinAlgorithm } from '../../engine/query/types'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import { EMPTY_SCHEMA, type Schema } from '../../engine/schema/types'
import { installLayoutMocks } from '../../test/layoutMocks'
import type { QueryJobResult } from '../../workers/queryProtocol'
import { runQueryJob } from '../../workers/runQueryJob'
import { dataStore } from '../data'
import { indexStore } from '../index-lab'
import { schemaStore } from '../schema'
import { formatCount } from './format'
import { QueryTheater } from './QueryTheater'
import { theaterStore } from './theaterStore'

// jsdom has no Web Workers: run the real engine job in-process instead.
const jobs = vi.hoisted(() => ({ results: [] as QueryJobResult[] }))
vi.mock('../../workers/queryWorkerClient', async () => {
  const { JobError } = await import('../../workers/jobClient')
  return {
    createQueryWorkerClient: () => ({
      run: (
        schema: Schema,
        config: DataConfig,
        sql: string,
        indexes: IndexDef[],
        joinAlgorithm?: JoinAlgorithm,
      ) => {
        const response = runQueryJob({ id: 1, schema, config, sql, indexes, joinAlgorithm })
        if (!response.ok) return Promise.reject(new JobError(response.message, response.line))
        jobs.results.push(response.result)
        return Promise.resolve(response.result)
      },
      dispose: () => {},
    }),
  }
})

/** A live cost counter's value; the before/after panel repeats the labels. */
function counter(label: string) {
  const term = screen.getAllByText(label).find((element) => element.tagName === 'DT')
  return term?.nextElementSibling?.textContent
}

async function runExampleJoin() {
  render(<QueryTheater />)
  fireEvent.click(screen.getByRole('button', { name: 'Use 20 rows per table' }))
  fireEvent.click(screen.getByRole('button', { name: 'Run query' }))
  await screen.findByRole('group', { name: 'Playback' })
  const result = jobs.results.at(-1)
  if (!result) throw new Error('The query did not run')
  // The run starts playing by itself; take over the controls.
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
  fireEvent.click(screen.getByRole('button', { name: 'Back to start' }))
  return result
}

describe('QueryTheater', () => {
  beforeAll(installLayoutMocks)

  beforeEach(() => {
    jobs.results = []
    schemaStore.setState({
      schema: EMPTY_SCHEMA,
      positions: {},
      sql: '',
      parseError: null,
      warnings: [],
      flash: null,
    })
    dataStore.setState({ seed: 5, rowCounts: {}, generators: {}, selectedTableId: null })
    theaterStore.setState(theaterStore.getInitialState())
    indexStore.setState({ indexes: [] })
  })

  it('asks for a schema when there are no tables', () => {
    const onOpenSchema = vi.fn()
    render(<QueryTheater onOpenSchema={onOpenSchema} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open Schema' }))
    expect(onOpenSchema).toHaveBeenCalledOnce()
  })

  it('plays the 3-table join step by step and ends on the full result', async () => {
    schemaStore.getState().loadSql(EXAMPLE_SCHEMA_SQL)
    const result = await runExampleJoin()

    // Small tables record every step: nothing is skipped.
    expect(result.truncated).toBe(false)
    expect(screen.queryByRole('note')).toBeNull()
    expect(screen.getByRole('slider', { name: 'Step' }).getAttribute('max')).toBe(
      String(result.steps.length),
    )
    expect(counter('Rows examined')).toBe('0')

    // Step one: the outer loop reads the first customer.
    fireEvent.click(screen.getByRole('button', { name: 'Step forward' }))
    expect(screen.getByText('Read c #1')).toBeTruthy()
    expect(counter('Rows examined')).toBe('1')
    const customers = screen.getByRole('region', { name: 'Table customers AS c' })
    expect(customers.querySelector('[aria-current="true"]')?.getAttribute('data-tone')).toBe(
      'scanned',
    )
    expect(
      screen.getByRole('button', { name: /^Scan customers AS c/ }).getAttribute('aria-current'),
    ).toBe('step')

    // Arrow keys step too, and step back undoes.
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByText('Read o #1')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(screen.getByText('Read c #1')).toBeTruthy()

    // The end shows the exact totals and every result row.
    fireEvent.click(screen.getByRole('button', { name: 'Skip to end' }))
    expect(counter('Rows examined')).toBe(formatCount(result.cost.rowsExamined))
    expect(counter('Comparisons')).toBe(formatCount(result.cost.comparisons))
    expect(counter('Result rows')).toBe(formatCount(result.rowCount))
    const table = screen.getByRole('region', { name: 'Result' })
    expect(within(table).getAllByRole('row')).toHaveLength(result.rows.length + 1)
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['full_name', 'order_id', 'product_id', 'quantity'])
  })

  it('fills the result one emit at a time while scrubbing', async () => {
    schemaStore.getState().loadSql(EXAMPLE_SCHEMA_SQL)
    const result = await runExampleJoin()
    const firstEmit = result.steps.findIndex((step) => step.type === 'emit')
    const slider = screen.getByRole('slider', { name: 'Step' })
    const table = screen.getByRole('region', { name: 'Result' })

    fireEvent.change(slider, { target: { value: String(firstEmit) } })
    expect(within(table).getByText('No rows yet.')).toBeTruthy()
    fireEvent.change(slider, { target: { value: String(firstEmit + 1) } })
    expect(screen.getByText('Sent result row 1')).toBeTruthy()
    expect(within(table).getAllByRole('row')).toHaveLength(2)
  })

  it('cuts rows examined when a filtered column gets an index, and redraws the plan', async () => {
    schemaStore.getState().loadSql(EXAMPLE_SCHEMA_SQL)
    theaterStore.getState().setSql('SELECT id, status FROM orders WHERE customer_id = 3')
    const before = await runExampleJoin()
    expect(screen.getByRole('button', { name: /^Scan orders/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Filter/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Skip to end' }))
    expect(counter('Rows examined')).toBe(formatCount(before.cost.rowsExamined))

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add index on orders.customer_id' }))
    })
    const after = jobs.results.at(-1)
    if (!after || after === before) throw new Error('Adding the index did not run the query again')

    // The scan became an index seek and the filter it answers is gone from the tree.
    expect(await screen.findByRole('button', { name: /^Index seek orders/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Filter/ })).toBeNull()
    // An index change opens on the final counts, which are lower.
    expect(after.cost.rowsExamined).toBeLessThan(before.cost.rowsExamined)
    expect(counter('Rows examined')).toBe(formatCount(after.cost.rowsExamined))
    expect(after.rows).toEqual(before.rows)
    const comparison = screen.getByRole('region', { name: 'Before and after indexes' })
    const drop = Math.round((1 - after.cost.rowsExamined / before.cost.rowsExamined) * 100)
    expect(within(comparison).getAllByText(`▼ ${drop}% less`).length).toBeGreaterThan(0)
    expect(screen.getByText('used by this query')).toBeTruthy()

    // Clicking an operator shows the rows it took in and passed on.
    fireEvent.click(screen.getByRole('button', { name: /^Index seek orders/ }))
    const details = screen.getByRole('complementary', { name: 'Details of Index seek orders' })
    expect(within(details).getByText('Rows out').nextElementSibling?.textContent).toBe(
      formatCount(after.rowCount),
    )

    // Taking the index away brings the scan back.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remove index on orders.customer_id' }))
    })
    expect(await screen.findByRole('button', { name: /^Scan orders/ })).toBeTruthy()
  })

  it('runs the same join as a hash join and a merge join, with their own views', async () => {
    schemaStore.getState().loadSql(EXAMPLE_SCHEMA_SQL)
    const nested = await runExampleJoin()
    expect(screen.queryByRole('region', { name: 'Hash table' })).toBeNull()

    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Hash join' }))
    })
    const hash = jobs.results.at(-1)
    if (!hash || hash === nested) throw new Error('Switching the algorithm did not run again')
    expect(hash.joinAlgorithm).toBe('hash')
    expect(hash.rows).toEqual(nested.rows)
    expect(hash.cost.rowsExamined).toBeLessThan(nested.cost.rowsExamined)
    expect(await screen.findAllByRole('button', { name: /^Hash join/ })).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back to start' }))
    fireEvent.click(screen.getByRole('button', { name: 'Step forward' }))
    fireEvent.click(screen.getByRole('button', { name: 'Step forward' }))
    // The run starts by filing the joined table's rows in its hash table.
    expect(hash.steps.slice(0, 2).map((step) => step.type)).toEqual(['build', 'build'])
    expect(screen.getByRole('region', { name: 'Hash table' }).textContent).toMatch(
      /2 rows of oi filed/,
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Merge join' }))
    })
    const merge = jobs.results.at(-1)
    expect(merge?.joinAlgorithm).toBe('merge')
    expect(merge?.rows.length).toBe(nested.rows.length)
    fireEvent.click(screen.getByRole('button', { name: 'Skip to end' }))
    const lanes = screen.getByRole('region', { name: 'Merge join' })
    expect(within(lanes).getAllByRole('list')).toHaveLength(2)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('says when a join stays a nested loop', async () => {
    schemaStore.getState().loadSql(EXAMPLE_SCHEMA_SQL)
    theaterStore.getState().setJoinAlgorithm('hash')
    theaterStore
      .getState()
      .setSql('SELECT c.id, o.id FROM customers c JOIN orders o ON o.customer_id < c.id')
    await runExampleJoin()
    expect(screen.getByRole('note').textContent).toMatch(
      /The join with orders o stays a nested loop/,
    )
    expect(screen.queryByRole('region', { name: 'Hash table' })).toBeNull()
  })

  it('shows the line of a query error', async () => {
    schemaStore.getState().loadSql(EXAMPLE_SCHEMA_SQL)
    theaterStore.getState().setSql('SELECT id\nFROM orders\nWHERE id >')
    render(<QueryTheater />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Run query' }))
    })
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Line 3: /)

    act(() => theaterStore.getState().setSql('SELECT id FROM nowhere'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Run query' }))
    })
    expect(screen.getByRole('alert').textContent).toMatch(/Table "nowhere" does not exist/)
  })
})
