// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import { parseSchemaSql } from '../../engine/schema/parseSchemaSql'
import { EMPTY_SCHEMA } from '../../engine/schema/types'
import { sequentialIds } from '../../test/ids'
import { installLayoutMocks } from '../../test/layoutMocks'
import { runTxJob } from '../../workers/runTxJob'
import type { TxJobRequest } from '../../workers/txProtocol'
import { dataStore } from '../data'
import { schemaStore } from '../schema'
import { TransactionsLab } from './TransactionsLab'
import { txStore } from './txStore'

// jsdom has no Web Workers: build the tables in-process with the real job.
vi.mock('../../workers/txWorkerClient', () => ({
  createTxWorkerClient: () => ({
    run: (schema: TxJobRequest['schema'], config: TxJobRequest['config']) => {
      const response = runTxJob({ id: 1, schema, config })
      return response.ok ? Promise.resolve(response.result) : Promise.reject(new Error('failed'))
    },
    dispose: () => {},
  }),
}))

beforeAll(() => installLayoutMocks())

beforeEach(() => {
  txStore.setState(txStore.getInitialState())
  schemaStore.setState({ schema: EMPTY_SCHEMA })
})

const sessionPanel = (session: 'A' | 'B') =>
  screen.getByRole('region', { name: `Session ${session}` })

function playSteps(count: number) {
  for (let step = 0; step < count; step += 1) {
    fireEvent.click(screen.getByRole('button', { name: /^Play step/ }))
  }
}

describe('TransactionsLab demos', () => {
  it('plays the dirty read at read committed: A waits for B, then reads the real balance', () => {
    render(<TransactionsLab />)
    fireEvent.click(screen.getByRole('button', { name: 'Dirty read' }))
    expect(screen.getByText(/Read committed predicts:/)).toBeTruthy()

    playSteps(4)
    expect(within(sessionPanel('A')).getAllByText('Waiting for B').length).toBeGreaterThan(0)
    expect(
      screen.getByRole('img', { name: 'B holds an exclusive (write) lock on row 1 of accounts' }),
    ).toBeTruthy()
    const timeline = screen.getByRole('region', { name: 'Timeline' })
    expect(
      within(timeline).getByText(/A waits for B · S on accounts row 1 · still waiting/),
    ).toBeTruthy()

    playSteps(1)
    const logA = within(sessionPanel('A'))
    expect(logA.getByRole('cell', { name: '100' })).toBeTruthy()
    expect(within(timeline).getByText(/got it at step 5/)).toBeTruthy()
  })

  it('shows the dirty value at read uncommitted', () => {
    render(<TransactionsLab />)
    fireEvent.click(screen.getByRole('button', { name: 'Dirty read' }))
    fireEvent.change(screen.getByLabelText('Isolation, both sessions'), {
      target: { value: 'read-uncommitted' },
    })
    playSteps(4)
    expect(within(sessionPanel('A')).getByRole('cell', { name: '60' })).toBeTruthy()
  })

  it('ends the deadlock demo with B rolled back', () => {
    render(<TransactionsLab />)
    fireEvent.click(screen.getByRole('button', { name: 'Deadlock' }))
    playSteps(6)
    expect(
      within(sessionPanel('B')).getByText(/^Deadlock: B waits for A, A waits for B/),
    ).toBeTruthy()
    expect(screen.getByText(/deadlock: rolled back/)).toBeTruthy()
  })
})

describe('TransactionsLab free play', () => {
  it('offers the demos and the Schema tab when the project has no tables', () => {
    const openSchema = vi.fn()
    render(<TransactionsLab onOpenSchema={openSchema} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open Schema' }))
    expect(openSchema).toHaveBeenCalled()
  })

  it("runs statements on the project's tables and shows the locks they hold", async () => {
    const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
    if (!parsed.ok) throw new Error(parsed.error.message)
    schemaStore.setState({ schema: parsed.schema })
    dataStore.getState().setRowCounts(
      parsed.schema.tables.map((table) => table.id),
      30,
    )
    render(<TransactionsLab />)
    expect(await screen.findByRole('region', { name: 'Table customers' })).toBeTruthy()

    act(() => txStore.getState().setDraft('A', 'BEGIN; DELETE FROM customers WHERE id = 1'))
    fireEvent.click(screen.getByRole('button', { name: 'Run in A' }))
    expect(
      screen.getByRole('img', { name: 'A holds an exclusive (write) lock on row 1 of customers' }),
    ).toBeTruthy()
    expect(screen.getByText('deleted by A')).toBeTruthy()

    act(() => txStore.getState().setDraft('B', 'SELECT * FROM customers WHERE id = 1'))
    fireEvent.click(screen.getByRole('button', { name: 'Run in B' }))
    expect(screen.getByRole('button', { name: 'Run in B' })).toHaveProperty('disabled', true)

    act(() => txStore.getState().setDraft('A', 'COMMIT'))
    fireEvent.click(screen.getByRole('button', { name: 'Run in A' }))
    expect(within(sessionPanel('B')).getByText('0 rows')).toBeTruthy()
  })
})
