// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DataConfig } from '../../engine/data/types'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import { EMPTY_SCHEMA, type Schema } from '../../engine/schema/types'
import { runDataJob } from '../../workers/runDataJob'
import { schemaStore } from '../schema'
import { DataForge } from './DataForge'
import { dataStore } from './dataStore'

// jsdom has no Web Workers: run the real job in-process instead.
const jobs = vi.hoisted(() => ({ configs: [] as DataConfig[] }))
vi.mock('../../workers/dataWorkerClient', () => ({
  SupersededError: class SupersededError extends Error {},
  createDataWorkerClient: () => ({
    run: (schema: Schema, config: DataConfig, previewRows: number) => {
      jobs.configs.push(config)
      const response = runDataJob({ id: 1, schema, config, previewRows })
      return response.ok
        ? Promise.resolve(response.result)
        : Promise.reject(new Error(response.message))
    },
    dispose: () => {},
  }),
}))

const status = () => screen.getByRole('status')

describe('DataForge', () => {
  beforeEach(() => {
    jobs.configs = []
    schemaStore.setState({
      schema: EMPTY_SCHEMA,
      positions: {},
      sql: '',
      parseError: null,
      warnings: [],
      flash: null,
    })
    dataStore.setState({ seed: 42, rowCounts: {}, generators: {}, selectedTableId: null })
  })

  it('asks for a schema when there are no tables', () => {
    const onOpenSchema = vi.fn()
    render(<DataForge onOpenSchema={onOpenSchema} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open Schema' }))
    expect(onOpenSchema).toHaveBeenCalledOnce()
  })

  it('fills the example schema, parents first, and reports it valid', async () => {
    schemaStore.getState().loadSql(EXAMPLE_SCHEMA_SQL)
    render(<DataForge />)

    const list = screen.getByRole('navigation', { name: 'Tables to fill' })
    const names = within(list)
      .getAllByRole('button')
      .map((button) => button.textContent)
    expect(names).toEqual([
      '1customers',
      '2products',
      '3ordersafter customers',
      '4order_itemsafter orders, products',
      '5reviewsafter products, customers',
    ])

    expect(await within(status()).findByText(/^Valid:/)).toBeTruthy()
    expect(status().textContent).toMatch(/^5,000 rows in \d+ ms/)
    expect(screen.getByRole('heading', { name: 'customers' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Preview of customers' })).toBeTruthy()
    expect(screen.getByText('First 20 of 1,000 rows')).toBeTruthy()
  })

  it('regenerates with 10,000 rows from the exact row count box (roadmap "Done when")', async () => {
    schemaStore.getState().loadSql(EXAMPLE_SCHEMA_SQL)
    render(<DataForge />)
    await within(status()).findByText(/^Valid:/)

    const box = screen.getByRole('textbox', { name: 'Exact row count for orders' })
    fireEvent.change(box, { target: { value: '10,000' } })
    fireEvent.blur(box)

    expect(await within(status()).findByText(/^Valid:/)).toBeTruthy()
    expect(status().textContent).toMatch(/^14,000 rows in/)
    expect(
      screen.getByRole('slider', { name: 'Rows in orders' }).getAttribute('aria-valuetext'),
    ).toBe('10,000 rows')
  })

  it('switches a column to another generator and keeps the same seed', async () => {
    schemaStore.getState().loadSql(EXAMPLE_SCHEMA_SQL)
    render(<DataForge />)
    fireEvent.click(screen.getByRole('button', { name: /^3\s*orders/ }))
    await within(status()).findByText(/^Valid:/)

    fireEvent.change(screen.getByRole('combobox', { name: 'Generator for status' }), {
      target: { value: 'boolean' },
    })
    await within(status()).findByText(/^Valid:/)

    const last = jobs.configs.at(-1)
    expect(last?.seed).toBe(42)
    expect(Object.values(last?.generators ?? {})).toEqual([{ kind: 'boolean' }])
    expect(screen.getByRole('table', { name: 'Distribution of status' }).textContent).toMatch(
      /true/,
    )
  })

  it('shows foreign key columns as fixed, with a skew choice', async () => {
    schemaStore.getState().loadSql(EXAMPLE_SCHEMA_SQL)
    render(<DataForge />)
    fireEvent.click(screen.getByRole('button', { name: /^3\s*orders/ }))

    const select = screen.getByRole<HTMLSelectElement>('combobox', {
      name: 'Generator for customer_id',
    })
    expect(select.disabled).toBe(true)
    expect(select.textContent).toBe('Foreign key → customers.id')
    fireEvent.click(screen.getAllByRole('radio', { name: 'Realistic' })[0] as HTMLElement)
    await within(status()).findByText(/^Valid:/)
    expect(Object.values(jobs.configs.at(-1)?.generators ?? {})).toEqual([
      { kind: 'foreignKey', skew: 'realistic' },
    ])
  })
})
