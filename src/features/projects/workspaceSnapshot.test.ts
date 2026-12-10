// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import { decodeSnapshot, encodeSnapshot } from '../../lib/projectSnapshot'
import { compareStore } from '../compare'
import { dataStore } from '../data'
import { indexStore } from '../index-lab'
import { optimizerStore } from '../optimizer'
import { schemaStore } from '../schema'
import { theaterStore } from '../theater'
import { applySnapshot, captureWorkspace, emptySnapshot } from './workspaceSnapshot'

/** A workspace with something set in every tab, the way a user leaves it. */
function fillWorkspace() {
  schemaStore.getState().loadSql(EXAMPLE_SCHEMA_SQL)
  const { schema } = schemaStore.getState()
  const orders = schema.tables.find((table) => table.name === 'orders')
  const status = orders?.columns.find((column) => column.name === 'status')
  const placed = orders?.columns.find((column) => column.name === 'placed_at')
  if (!orders || !status || !placed) throw new Error('example schema changed')
  schemaStore.getState().moveTable(orders.id, { x: 712, y: 33 })
  const data = dataStore.getState()
  data.setSeed(1234)
  data.setRowCount(orders.id, 321)
  data.setGenerator(status.id, { kind: 'pick', values: ['new', "it's done"], skew: 'realistic' })
  data.setGenerator(placed.id, { kind: 'date', from: '2023-01-01', to: '2023-12-31' })
  indexStore.getState().addIndex({ tableId: orders.id, columnId: status.id })
  theaterStore.getState().setSql('SELECT status FROM orders')
  theaterStore.getState().setJoinAlgorithm('merge')
  compareStore.getState().setQueries([
    { slot: 1, sql: 'SELECT 1' },
    { slot: 3, sql: 'SELECT 3' },
  ])
  optimizerStore.getState().setSql('SELECT * FROM orders')
}

function resetWorkspace() {
  schemaStore.getState().replaceSchema({ tables: [] }, {})
  dataStore.setState({ seed: 1, rowCounts: {}, generators: {}, selectedTableId: null })
  indexStore.setState({ indexes: [] })
  theaterStore.setState(theaterStore.getInitialState())
  compareStore.setState(compareStore.getInitialState())
  optimizerStore.setState(optimizerStore.getInitialState())
}

describe('workspace snapshots', () => {
  beforeEach(resetWorkspace)

  it('captures every tab and restores the same workspace through storage', () => {
    fillWorkspace()
    const saved = captureWorkspace('Shop')
    expect(saved.queries).toEqual({
      theater: 'SELECT status FROM orders',
      joinAlgorithm: 'merge',
      compare: ['SELECT 1', 'SELECT 3'],
      optimizer: 'SELECT * FROM orders',
    })

    // Through the same encoding and strict validation a share link goes through.
    const decoded = decodeSnapshot(encodeSnapshot(saved))
    if (!decoded.ok) throw new Error(decoded.message)
    expect(decoded.snapshot).toEqual(saved)

    resetWorkspace()
    theaterStore.setState({ status: 'done', runId: 4 })
    applySnapshot(decoded.snapshot)
    expect(captureWorkspace('Shop')).toEqual(saved)
    // Earlier results are gone, so nothing from another project is on screen.
    expect(theaterStore.getState()).toMatchObject({ status: 'idle', result: null })
    expect(schemaStore.getState().sql).toMatch(/^CREATE TABLE/)
  })

  it('starts a blank project with a fresh seed', () => {
    fillWorkspace()
    applySnapshot(emptySnapshot())
    const blank = captureWorkspace('Untitled project')
    expect(blank.schema.tables).toEqual([])
    expect(blank.indexes).toEqual([])
    expect(blank.queries.theater).toBeNull()
    expect(blank.data.seed).not.toBe(1234)
  })

  it('leaves Compare on its own suggestions when fewer than two queries were saved', () => {
    applySnapshot({
      ...emptySnapshot(),
      queries: { ...emptySnapshot().queries, compare: ['SELECT 1'] },
    })
    expect(compareStore.getState().queries).toBeNull()
  })
})
