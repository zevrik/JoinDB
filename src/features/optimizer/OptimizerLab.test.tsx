// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import { parseSchemaSql } from '../../engine/schema/parseSchemaSql'
import { EMPTY_SCHEMA } from '../../engine/schema/types'
import { sequentialIds } from '../../test/ids'
import { installLayoutMocks } from '../../test/layoutMocks'
import type { OptimizeSettings } from '../../workers/optimizeWorkerClient'
import { runOptimizeJob } from '../../workers/runOptimizeJob'
import { dataStore } from '../data'
import { indexStore } from '../index-lab'
import { schemaStore } from '../schema'
import { optimizerStore } from './optimizerStore'
import { OptimizerLab } from './OptimizerLab'

// jsdom has no Web Workers: run the real optimize job in-process, with a smaller work limit.
vi.mock('../../workers/optimizeWorkerClient', async () => {
  const { JobError } = await import('../../workers/jobClient')
  return {
    createOptimizeWorkerClient: () => ({
      run: (settings: OptimizeSettings) => {
        const response = runOptimizeJob({ ...settings, id: 1, maxWork: 1_000_000 })
        return response.ok
          ? Promise.resolve(response.result)
          : Promise.reject(new JobError(response.message, response.line))
      },
      dispose: () => {},
    }),
  }
})

function loadExampleSchema(rows: number) {
  const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
  if (!parsed.ok) throw new Error(parsed.error.message)
  schemaStore.setState({ schema: parsed.schema })
  dataStore.getState().setRowCounts(
    parsed.schema.tables.map((table) => table.id),
    rows,
  )
}

async function findRewrites() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Find faster rewrites' }))
  })
  return screen.findByRole('region', { name: 'Rewrites' })
}

describe('OptimizerLab', () => {
  beforeAll(installLayoutMocks)

  beforeEach(() => {
    schemaStore.setState({ schema: EMPTY_SCHEMA })
    dataStore.setState({ seed: 3, rowCounts: {}, generators: {}, selectedTableId: null })
    optimizerStore.setState(optimizerStore.getInitialState())
    indexStore.setState({ indexes: [] })
  })

  it('asks for a schema when there are no tables', () => {
    const onOpenSchema = vi.fn()
    render(<OptimizerLab onOpenSchema={onOpenSchema} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open Schema' }))
    expect(onOpenSchema).toHaveBeenCalledOnce()
  })

  it('turns the slow comma join into a verified faster rewrite', async () => {
    // 150³ combinations are past the limit: the rows are compared on a smaller copy.
    loadExampleSchema(150)
    render(<OptimizerLab />)
    const rewrites = await findRewrites()

    expect(within(rewrites).getByRole('heading', { level: 2 }).textContent).toMatch(
      /verified faster$/,
    )
    const card = within(rewrites).getByRole('article', { name: /filter/i })
    expect(within(card).getByText(/^✓ Same rows on a smaller copy/)).toBeTruthy()
    expect(within(card).getByText('finishes where the original did not')).toBeTruthy()
    expect(within(card).getByText('more than 1,000,000')).toBeTruthy()

    // The rewritten query joins with ON, and the changed lines are marked.
    const sql = within(card).getByLabelText('Rewritten query')
    expect(sql.textContent).toMatch(/JOIN orders o ON/)
    expect(sql.querySelectorAll('[data-changed]').length).toBeGreaterThan(0)

    // Using it puts it in the editor and asks for a new run.
    fireEvent.click(within(card).getByRole('button', { name: 'Use this query' }))
    expect(optimizerStore.getState().sql).toMatch(/JOIN orders o ON/)
    expect(screen.getByText('The query changed since the last run. Run it again.')).toBeTruthy()
  })

  it('measures both versions when they fit the data', async () => {
    loadExampleSchema(20)
    render(<OptimizerLab />)
    fireEvent.click(screen.getByRole('button', { name: 'SELECT *' }))
    const rewrites = await findRewrites()
    const card = within(rewrites).getByRole('article', { name: /columns/i })
    expect(within(card).getByText('✓ Same rows on your data')).toBeTruthy()
    expect(within(card).getByText(/hands back .* values instead of/)).toBeTruthy()
    expect(within(card).getAllByText(/rows read/)).toHaveLength(2)
  })

  it('shows the error line of a query that does not run', async () => {
    loadExampleSchema(20)
    optimizerStore.getState().setSql('SELECT id\nFROM nowhere')
    render(<OptimizerLab />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Find faster rewrites' }))
    })
    expect((await screen.findByRole('alert')).textContent).toMatch(/Table "nowhere" does not exist/)
  })
})
