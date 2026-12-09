// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DataConfig } from '../../engine/data/types'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import { EMPTY_SCHEMA, type Schema } from '../../engine/schema/types'
import { installLayoutMocks } from '../../test/layoutMocks'
import type { QueryJobResult } from '../../workers/queryProtocol'
import { runQueryJob } from '../../workers/runQueryJob'
import { dataStore } from '../data'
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
      run: (schema: Schema, config: DataConfig, sql: string) => {
        const response = runQueryJob({ id: 1, schema, config, sql })
        if (!response.ok) return Promise.reject(new JobError(response.message, response.line))
        jobs.results.push(response.result)
        return Promise.resolve(response.result)
      },
      dispose: () => {},
    }),
  }
})

const counter = (label: string) =>
  within(screen.getByText(label).closest('div') ?? document.body).getByRole('definition')
    .textContent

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
      within(screen.getByRole('list', { name: 'Query plan' }))
        .getByText('Scan customers AS c')
        .closest('li')
        ?.getAttribute('aria-current'),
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
